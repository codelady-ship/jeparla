import { fold } from "@/lib/merchant/autofill";
import { namesPiece, type ChatOptions } from "@/lib/merchant/chat/understand";
import {
  heading,
  isContact,
  NO_CELLS,
  productCells,
  saysSomething,
  storeFacts,
  type ProductCells,
  type StoreFacts,
} from "./facts";

/** A catalog PDF as the server read it (`SamplePdfDto`). */
export type PdfPhoto = {
  /** Null when the photo is smaller than a product photo may be. */
  key: string | null;
  sha256: string;
  width: number;
  height: number;
  label: string;
  caption: string;
};
export type PdfPage = { number: number; text: string; photos: PdfPhoto[] };
export type PdfCatalog = { title: string | null; pages: PdfPage[] };

/** What was not taken, for the result: `what` is a page number or a file name. */
export type IntakeNote = {
  code:
    | "smallPhoto"
    | "unclearPage"
    | "noPhoto"
    /** In a package: kept for the store's chat, not on the page (#735). */
    | "waits"
    | "unplaced"
    | "badFile"
    | "badVideo"
    | "tooMany"
    | "badValue"
    | "otherPdf";
  what: string;
};

export type FoundPhoto = { sha256: string; aiGenerated: boolean };
export type FoundProduct = ProductCells & {
  /** "" when the files give it no number. */
  ref: string;
  images: FoundPhoto[];
  video: FoundPhoto | null;
};
export type Found = { facts: StoreFacts; products: FoundProduct[]; notes: IntakeNote[] };

const AI =
  /(?<!\p{L})ai(?!\p{L})|suni intellekt|искусственн\p{L}* интеллект|(?<!\p{L})ии(?!\p{L})/u;
const saysAi = (text: string) => AI.test(fold(text));
/** "Sizdən lazımdır: çəki": a note to the store, never about the piece. */
const TO_STORE = /^(?:sizden lazimdir|lazimdir|needed)/u;
const GENERIC =
  /kataloq|catalog|каталог|kolleksiya|collection|коллекц|numune|xos gel|welcome|endirim|qiymet|price|mehsul/u;
const linesOf = (text: string) => text.split("\n").filter(Boolean);

export function readCatalog(pdf: PdfCatalog, options: ChatOptions): Found {
  const { pages } = pdf;
  const seen = new Map<string, number>();
  for (const p of pages)
    for (const l of new Set(linesOf(p.text))) seen.set(l, (seen.get(l) ?? 0) + 1);
  /** Headers, footers, labels and contacts: on several pages, and nothing about a piece. */
  const about = (text: string) =>
    linesOf(text)
      .filter(
        (l) =>
          !isContact(l) &&
          !TO_STORE.test(fold(l)) &&
          (seen.get(l) === 1 || heading(l) || saysSomething(productCells(l, options))),
      )
      .join("\n");

  const facts = storeFacts(pages.map((p) => p.text).join("\n"));
  facts.name ||= storeName(pdf, seen);

  const products: FoundProduct[] = [];
  const notes: IntakeNote[] = [];
  const used = new Set<string>();
  const skipped: { page: number; photo: PdfPhoto }[] = [];
  const add = (page: PdfPage, photos: PdfPhoto[], text: string, clear: boolean) => {
    const large = photos.filter((p) => p.key);
    for (const p of photos)
      if (!p.key) notes.push({ code: "smallPhoto", what: String(page.number) });
    const cells = clear ? productCells(text, options) : { ...NO_CELLS, ref: "" };
    if (clear && !cells.nameAz) {
      // The first short line of the page that is no value is its heading.
      const [first = ""] = linesOf(text);
      if (first.length >= 3 && first.length <= 60 && !/[\d.!?]$/.test(first)) cells.nameAz = first;
    }
    if (large.length === 0) {
      if (photos.length === 0)
        notes.push({ code: "noPhoto", what: cells.nameAz || String(page.number) });
      return;
    }
    // The page says that something on it is made with AI, but not on which photo: all of them count.
    const marked = photos.some((p) => saysAi(p.label));
    const ai = (p: PdfPhoto) => saysAi(p.label) || (!marked && saysAi(page.text));
    const images = large.slice(0, 8).map((p) => ({ sha256: p.sha256, aiGenerated: ai(p) }));
    for (const p of large) used.add(p.sha256);
    products.push({ ...cells, images, video: null });
  };

  for (const page of pages) {
    const text = about(page.text);
    const lines = linesOf(text);
    const headings = lines.filter((l) => heading(l));
    const cells = productCells(text, options);
    const priced = Boolean(headings.length || cells.price || cells.weightGrams);
    if (page.photos.length === 0) {
      if (headings.length) for (const h of headings) notes.push({ code: "noPhoto", what: h });
      continue;
    }
    const ownContact = linesOf(page.text).some((l) => seen.get(l) === 1 && isContact(l));
    const cover = pages.length > 1 && !priced && (page.number === 1 || ownContact);
    if (cover) {
      skipped.push(...page.photos.map((photo) => ({ page: page.number, photo })));
      continue;
    }
    const named = page.photos.map((photo) => {
      const caption = about(photo.caption);
      const own = linesOf(caption).some((l) => heading(l) || namesPiece(l));
      return { photo, caption, own };
    });
    const pieces = named.filter((n) => n.own);
    if (pieces.length > 1) {
      for (const n of pieces) add(page, [n.photo], n.caption, true);
      for (const n of named)
        if (!n.own) notes.push({ code: "unplaced", what: String(page.number) });
    } else if (headings.length > 1) {
      // Several pieces, and it is not clear which photo is whose: the photos come without values.
      for (const n of named) add(page, [n.photo], "", false);
      notes.push({ code: "unclearPage", what: String(page.number) });
    } else add(page, page.photos, text, true);
  }
  for (const { page, photo } of skipped)
    if (!used.has(photo.sha256)) notes.push({ code: "unplaced", what: String(page) });
  return { facts, products, notes };
}

/** The name on the cover, when something else in the file agrees that it is one; else "" and the admin is asked. */
function storeName(pdf: PdfCatalog, seen: Map<string, number>): string {
  const cover = linesOf(pdf.pages[0]?.text ?? "");
  const title = fold(pdf.title ?? "");
  const name = cover.find(
    (l) =>
      !isContact(l) && l.length >= 2 && l.length <= 60 && !GENERIC.test(fold(l)) && !heading(l),
  );
  if (!name) return "";
  const known = (seen.get(name) ?? 0) > 1 || title.includes(fold(name));
  return known || (!namesPiece(name) && cover.indexOf(name) === 0 && cover.some(isContact))
    ? name
    : "";
}
