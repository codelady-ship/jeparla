import { fold } from "@/lib/merchant/autofill";
import type { ChatOptions } from "@/lib/merchant/chat/understand";
import { type Found, type FoundPhoto, type FoundProduct, type IntakeNote } from "./catalog-pdf";
import { heading, NO_CELLS, NO_FACTS, productCells, storeFacts, type ProductCells } from "./facts";

/** The admin's own files of a store in any usual shape (#646): photos and clips by name, a table, captions. */

export const pathOf = (f: File) => (f.webkitRelativePath || f.name).replaceAll("\\", "/");
const extension = (path: string) => /\.([a-z0-9]{2,5})$/i.exec(path)?.[1].toLowerCase() ?? "";

const kinds: Record<string, "photo" | "video" | "pdf" | "table" | "text"> = {
  ...Object.fromEntries(["jpg", "jpeg", "png", "webp", "heic", "heif"].map((e) => [e, "photo"])),
  ...Object.fromEntries(["mp4", "webm", "mov"].map((e) => [e, "video"])),
  pdf: "pdf",
  csv: "table",
  xlsx: "table",
  txt: "text",
  json: "text",
};
export const kindOf = (f: File) =>
  kinds[extension(f.name)] ??
  (f.type.startsWith("image/") ? "photo" : f.type.startsWith("video/") ? "video" : null);

/** Folders that hold what was put aside. */
const ASIDE = /^[_.]|qebul[-_ ]?olunma|rejected|^old$|kohne/u;
/** Folders named after what is in them. */
const KIND =
  /^(?:s(?:h)?ekil|image|img|photo|foto|video|ai(?!\p{L})|kataloq|catalog|yukleme|orijinal|original|studi|model|mehsul|product)/u;
/** Folders that are parts of one store, not stores. */
const PART = { test: (name: string) => KIND.test(name) || /^\d{1,3}$/.test(name) };

export type FolderPart = { name: string; files: File[] };

/** The chosen files store by store: the root itself, each of its folders, or each PDF of a pile of catalogs. */
export function storeFolders(all: File[]): FolderPart[] {
  const files = all.filter((f) => {
    const dirs = pathOf(f).split("/").slice(0, -1);
    return kindOf(f) && !dirs.slice(1).some((d) => ASIDE.test(fold(d))) && !f.name.startsWith(".");
  });
  const media = (f: File) => ["photo", "video", "pdf"].includes(kindOf(f)!);
  const direct = files.filter((f) => pathOf(f).split("/").length <= 2 && media(f));
  const byFolder = new Map<string, File[]>();
  for (const f of files) {
    const parts = pathOf(f).split("/");
    if (parts.length > 2 && !PART.test(fold(parts[1])))
      byFolder.set(parts[1], [...(byFolder.get(parts[1]) ?? []), f]);
  }
  const stores = [...byFolder].filter(([, list]) => list.some(media));
  const parts = files.some(
    (f) =>
      media(f) && PART.test(fold(pathOf(f).split("/")[1] ?? "")) && pathOf(f).split("/").length > 2,
  );
  if (stores.length > 1 || (stores.length === 1 && direct.length === 0 && !parts))
    return stores.map(([name, list]) => ({ name, files: list }));
  const pdfs = direct.filter((f) => kindOf(f) === "pdf");
  if (pdfs.length > 1 && !files.some((f) => kindOf(f) === "photo"))
    return pdfs.map((f) => ({ name: "", files: [f] }));
  const root = files.find((f) => pathOf(f).includes("/"));
  return files.length > 0 ? [{ name: root ? pathOf(root).split("/")[0] : "", files }] : [];
}

const ROLES: [number, RegExp][] = [
  [0, /(?<!\p{L})model(?!\p{L})/u],
  [1, /(?<!\p{L})(?:studiya|studio)(?!\p{L})/u],
];
const AI = /(?<!\p{L})ai(?!\p{L})/u;
/** 585 and the like at the start of a name say what the piece is made of. */
const NUMBER = /^(?!(?:375|583|585|750|875|916|925|950|999)(?!\d))(\d{1,3})(?=$|[\s_.()-])/u;

/** Which product a file belongs to, and its place in it: model, studio, original. */
export function spotOf(path: string) {
  const parts = path.split("/");
  const words = fold(parts.pop()!.replace(/\.[^.]+$/, "")).replaceAll("_", " ");
  const folder = parts.length > 1 ? fold(parts.at(-1)!) : "";
  const role = ROLES.find(([, word]) => word.test(words))?.[0] ?? 2;
  // Studio and model photos are made with AI unless the store says otherwise: it must not get them as its own.
  const ai = AI.test(words) || AI.test(folder.replaceAll("_", " ")) || role < 2;
  const core = words
    .replace(
      /(?<!\p{L})(?:model|studiya|studio|orijinal|original|ai|kesik|video|foto|photo|sekil)(?!\p{L})/gu,
      " ",
    )
    .replace(/^[\s-]+|[\s-]+$/g, "");
  // In a folder of its own ("02/1.jpg") the folder is the product, and the file's number only its place (#684).
  // "02/foto/1.jpg" too (#702), but not when the chosen folder itself, the store, has a number for a name.
  let at = parts.length - 1;
  while (at > 1 && KIND.test(fold(parts[at]))) at--;
  const product = fold(parts[at] ?? "");
  const own = /^\d{1,3}$/.test(product) ? product : null;
  const number = (own && NUMBER.exec(own)?.[1]) ?? NUMBER.exec(core)?.[1] ?? own;
  return {
    key: number ? number.padStart(2, "0") : core || words,
    numbered: number !== null,
    role,
    ai,
  };
}

/** Three digits after the point or comma: no price of a shop is written so. */
export const THOUSANDS = /[.,]\d{3}$/;

const DELIMITERS = [";", "\t", ","];
/** CSV of any usual delimiter, as rows of cells. */
export function csvRows(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const first = src.split("\n")[0];
  const cut = DELIMITERS.reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const row = rows.at(-1)!;
    const c = src[i];
    if (quoted && c === '"' && src[i + 1] === '"') row[row.length - 1] += src[++i];
    else if (c === '"' && (quoted || row.at(-1) === "")) quoted = !quoted;
    else if (!quoted && c === cut) row.push("");
    else if (!quoted && c === "\n") rows.push([""]);
    else if (quoted || c !== "\r") row[row.length - 1] += c;
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

const COLUMNS: [keyof ProductCells | "ref", RegExp][] = [
  ["ref", /^(?:n|no|№|nomre|number|sira|#)$/u],
  ["nameAz", /^(?:ad|adi|ad \(az\)|name|name az|mehsul|mehsulun adi|название)$/u],
  ["nameEn", /^(?:ad \(en\)|name en)$/u],
  ["nameRu", /^(?:ad \(ru\)|name ru)$/u],
  ["descriptionAz", /^(?:tesvir|tesvir \(az\)|description|description az|описание)$/u],
  ["descriptionEn", /^(?:tesvir \(en\)|description en)$/u],
  ["descriptionRu", /^(?:tesvir \(ru\)|description ru)$/u],
  ["category", /^(?:kateqoriya|category|category slug|категория)$/u],
  ["metal", /^(?:metal|металл)$/u],
  ["material", /^(?:material|материал)$/u],
  ["fineness", /^(?:eyar|proba|fineness|проба)$/u],
  ["weightGrams", /^(?:ceki|weight|вес)(?: ?(?:\(?(?:q|qr|qram|g|г)\)?))?$/u],
  ["size", /^(?:olcu|size|размер)$/u],
  ["price", /^(?:qiymet|price|цена)(?: ?\(?azn\)?)?$/u],
];

/** The rows of a table by the names of its columns; null when it is no list of products. */
export function tableProducts(
  rows: string[][],
  options: ChatOptions,
  notes: IntakeNote[],
): (ProductCells & { ref: string })[] | null {
  const head = rows[0]?.map((c) => fold(c.replaceAll("_", " ")).trim()) ?? [];
  const at = new Map(
    COLUMNS.flatMap(([field, word]) => {
      const i = head.findIndex((h) => word.test(h));
      return i < 0 ? [] : [[field, i] as const];
    }),
  );
  if (!at.has("nameAz")) return null;
  return rows.slice(1).map((row) => {
    const cell = (f: keyof ProductCells | "ref") => (at.has(f) ? (row[at.get(f)!] ?? "") : "");
    const name = cell("nameAz");
    const text = productCells(name, options);
    const bad = (value: string) => {
      if (value) notes.push({ code: "badValue", what: `${name}: ${value}` });
      return "";
    };
    const number = (value: string, price = false) => {
      const plain = value
        .replace(/\s?(?:azn|manat|₼|qram|qr|q|g)\.?$/iu, "")
        .replace(/[\s\u00a0]/g, "");
      // "1.250 AZN" is one thousand two hundred and fifty, or a slip: a price has two decimals at most (#683).
      if (price && THOUSANDS.test(plain)) return bad(value);
      return /^\d{1,8}([.,]\d{1,3})?$/.test(plain) && !/^0*[.,]?0*$/.test(plain)
        ? plain
            .replace(",", ".")
            .replace(/(\.\d*?)0+$/, "$1")
            .replace(/\.$/, "")
        : bad(value);
    };
    const said = productCells(`${cell("metal")} ${cell("material")}`, options);
    const metal = ["GOLD", "SILVER", "PLATINUM", "PALLADIUM"].includes(cell("metal"))
      ? cell("metal")
      : said.metal || (cell("metal") ? bad(cell("metal")) : "");
    const material = options.materials.some((m) => m.value === cell("material"))
      ? cell("material")
      : said.material;
    const stamp = cell("fineness").replace(/\D/g, "");
    const fineness = options.finenesses.some(
      (f) => f.metal === metal && String(f.fineness) === stamp,
    )
      ? stamp
      : bad(cell("fineness"));
    const wanted = cell("category");
    const category =
      options.categories.find((c) => c.value === wanted || fold(c.label) === fold(wanted))?.value ??
      (/^(?:uzukler|boyunbagilar)$/.test(wanted) ? wanted : text.category);
    return {
      ...NO_CELLS,
      ref: /^\d{1,3}$/.test(cell("ref")) ? cell("ref").padStart(2, "0") : "",
      nameAz: name.slice(0, 160),
      nameEn: cell("nameEn").slice(0, 160),
      nameRu: cell("nameRu").slice(0, 160),
      descriptionAz: cell("descriptionAz").slice(0, 1000),
      descriptionEn: cell("descriptionEn").slice(0, 1000),
      descriptionRu: cell("descriptionRu").slice(0, 1000),
      category,
      metal,
      material: metal ? "" : material,
      fineness,
      weightGrams: number(cell("weightGrams")),
      size: cell("size").slice(0, 20),
      price: number(cell("price"), true),
    };
  });
}

/** Two tables of the same pieces complete each other: the numbered one leads. */
function joined(tables: (ProductCells & { ref: string })[][]) {
  const [lead = [], ...rest] = tables.sort(
    (a, b) => Number(Boolean(b[0]?.ref)) - Number(Boolean(a[0]?.ref)),
  );
  return lead.map((row) => {
    const others = rest.flatMap((t) => t.filter((r) => fold(r.nameAz) === fold(row.nameAz)));
    return others.length === 1 ? filled(row, others[0]) : row;
  });
}

/** `row` with what only `other` says. */
export function filled<T extends ProductCells>(row: T, other: ProductCells): T {
  const out = { ...row };
  for (const field of Object.keys(NO_CELLS) as (keyof ProductCells)[])
    if (!out[field]) out[field] = other[field];
  // The post and its date say where the old price is from, not the new one (#685).
  if (row.price && row.price !== other.price) {
    out.postUrl = row.postUrl;
    out.postDate = row.postDate;
  }
  if (row.metal) out.material = "";
  if (row.material) out.metal = "";
  // A fineness belongs to its own metal only.
  if (!out.metal || (!row.fineness && row.metal && row.metal !== other.metal)) out.fineness = "";
  return out;
}

/** "gul-zergerlik" is Gul Zergerlik; "Downloads" or "Yeni qovluq" names no store. */
function folderName(raw: string): string {
  const name = raw.replaceAll("_", " ").trim();
  const plain = fold(name);
  if (
    /^(?:downloads?|desktop|dcim|camera|documents|yeni qovluq|new folder|magaza\p{L}*|stores?)(?!\p{L})/u.test(
      plain,
    ) ||
    PART.test(plain) ||
    !/\p{L}{2}/u.test(name)
  )
    return "";
  const words = name === name.toLowerCase() ? name.split(/[\s-]+/).filter(Boolean) : [name];
  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
    .slice(0, 80);
}

export type FolderReaders = {
  /** Null when the photo cannot be used; `small` when only its size is wrong. */
  photo: (file: File) => Promise<string | "small" | null>;
  video: (file: File) => Promise<string | null>;
  sheet: (file: File) => Promise<string[][]>;
};

export async function readFolder(
  { name, files }: FolderPart,
  options: ChatOptions,
  read: FolderReaders,
): Promise<Found> {
  const notes: IntakeNote[] = [];
  const sorted = [...files].sort((a, b) =>
    pathOf(a).localeCompare(pathOf(b), "en", { numeric: true }),
  );
  const of = (kind: string) => sorted.filter((f) => kindOf(f) === kind);

  const groups = new Map<
    string,
    { numbered: boolean; images: (FoundPhoto & { role: number })[]; video: File | null }
  >();
  const group = (file: File) => {
    const spot = spotOf(pathOf(file));
    // A phone may name every photo "image.jpg": two of the same kind are two pieces.
    for (let n = 2; !spot.numbered && kindOf(file) === "photo"; n++) {
      if (!groups.get(spot.key)?.images.some((i) => i.role === spot.role)) break;
      spot.key = `${spotOf(pathOf(file)).key} ${n}`;
    }
    const g = groups.get(spot.key) ?? { numbered: spot.numbered, images: [], video: null };
    groups.set(spot.key, g);
    return { ...spot, g };
  };
  for (const file of of("photo")) {
    const sha256 = await read.photo(file);
    if (sha256 === null || sha256 === "small") {
      notes.push({ code: sha256 ? "smallPhoto" : "badFile", what: file.name });
      continue;
    }
    const { g, role, ai } = group(file);
    if (!g.images.some((i) => i.sha256 === sha256))
      g.images.push({ sha256, aiGenerated: ai, role });
  }
  for (const file of of("video")) {
    const { g } = group(file);
    if (g.video) notes.push({ code: "badVideo", what: file.name });
    else g.video = file;
  }

  // ---- words
  const texts = new Map<string, string>();
  const facts = { ...NO_FACTS };
  for (const file of of("text")) {
    const text = await file.text();
    const spot = spotOf(pathOf(file));
    if (spot.numbered && extension(file.name) === "txt") {
      texts.set(spot.key, text);
      continue;
    }
    const said = storeFacts(text);
    for (const f of Object.keys(facts) as (keyof typeof facts)[]) facts[f] ||= said[f];
    if (extension(file.name) === "txt")
      for (const part of text.split(/\n(?=\s*\d{1,2}[.):\s-])/)) {
        const [first, ...more] = part.trim().split("\n");
        const head = heading(first.replace(/^(\d{1,2}):/, "$1."));
        if (head) texts.set(head.ref, [head.name, ...more].join("\n"));
      }
  }
  facts.name ||= folderName(name);

  const tables: (ProductCells & { ref: string })[][] = [];
  for (const file of of("table")) {
    try {
      const rows =
        extension(file.name) === "xlsx" ? await read.sheet(file) : csvRows(await file.text());
      const found = tableProducts(rows, options, notes);
      if (found) tables.push(found);
    } catch {
      notes.push({ code: "badFile", what: file.name });
    }
  }
  let rows = joined(tables);
  // Rows without numbers are the numbered photos in order only when both count the same, 1 to n.
  const numbers = [...groups]
    .filter(([, g]) => g.numbered && g.images.length > 0)
    .map(([key]) => key);
  if (rows.length > 0 && rows.every((r) => !r.ref)) {
    const inOrder =
      numbers.length === rows.length && [...numbers].sort().every((n, i) => Number(n) === i + 1);
    if (inOrder) rows = rows.map((r, i) => ({ ...r, ref: String(i + 1).padStart(2, "0") }));
  }

  // ---- products
  const products: FoundProduct[] = [];
  for (const [key, g] of groups) {
    if (g.images.length === 0) {
      if (g.video) notes.push({ code: "unplaced", what: g.video.name });
      continue;
    }
    const row = rows.find((r) => r.ref && r.ref === key);
    const text = texts.get(key);
    const said = text ? productCells(text, options) : null;
    const cells = row && said ? filled(row, said) : (row ?? said ?? NO_CELLS);
    const images = g.images.sort((a, b) => a.role - b.role);
    if (images.length > 8) notes.push({ code: "tooMany", what: images.length + "" });
    const clip = g.video && (await read.video(g.video));
    if (g.video && !clip) notes.push({ code: "badVideo", what: g.video.name });
    const kept = images.slice(0, 8).map(({ sha256, aiGenerated }) => ({ sha256, aiGenerated }));
    products.push({
      ...cells,
      ref: g.numbered ? key : "",
      images: kept,
      // A clip is made of the product's photos: with an AI photo among them it is labelled as AI.
      video: clip
        ? {
            sha256: clip,
            aiGenerated: kept.some((i) => i.aiGenerated) || spotOf(pathOf(g.video!)).ai,
          }
        : null,
    });
  }
  for (const r of rows)
    if (!r.ref || !products.some((p) => p.ref === r.ref))
      notes.push({ code: "noPhoto", what: r.nameAz });
  return { facts, products, notes };
}
