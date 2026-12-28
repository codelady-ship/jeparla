import { fold } from "@/lib/merchant/autofill";
import { finenessesOf, readMessage, type ChatOptions } from "@/lib/merchant/chat/understand";
import { parseInstagram } from "@/lib/merchant/posts";
import { CITIES } from "@/lib/seller/cities";
import { normalizePhone } from "@/lib/seller/schemas";
import type { PackageProduct } from "./package";

/** What a text says about a store and its pieces (#646), by the rules of the seller chat. What is not clear stays "". */

export type StoreFacts = Record<"name" | "instagram" | "whatsapp" | "city" | "address", string>;
export type ProductCells = Omit<PackageProduct, "ref" | "images" | "video">;

export const NO_FACTS: StoreFacts = {
  name: "",
  instagram: "",
  whatsapp: "",
  city: "",
  address: "",
};
export const NO_CELLS: ProductCells = {
  nameAz: "",
  nameEn: "",
  nameRu: "",
  descriptionAz: "",
  descriptionEn: "",
  descriptionRu: "",
  category: "",
  metal: "",
  material: "",
  fineness: "",
  weightGrams: "",
  size: "",
  price: "",
  postUrl: "",
  postDate: "",
};

const HANDLE = /(?<![\w.@])@([A-Za-z0-9_.]{2,30})|instagram\.com\/([A-Za-z0-9_.]{2,30})/gi;
const PHONE = /(?<!\d)(?:\+?\s?994|0)[\s()-]*\d{2}[\s()-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}(?!\d)/g;
const LABELLED: [keyof StoreFacts, RegExp][] = [
  ["name", /^(?:magaza(?:nin adi)?|ad|adi|store(?: name)?|name|магазин|название)\s*[:=]\s*/u],
  ["address", /^(?:unvan|address|адрес)\s*[:=]\s*/u],
  ["city", /^(?:seher|city|город)\s*[:=]\s*/u],
];
const PLACE =
  /(?<!\p{L})(?:t\/m|kuc(?:esi)?|prospekt[i]?|metro(?:su)?|merkezi?|center|plaza|bazari?|mall|ул\.|улица|проспект|метро)(?!\p{L})/u;

const contactless = (line: string) =>
  line
    .replace(HANDLE, "")
    .replace(PHONE, "")
    .replace(/whats?app|instagram/gi, "")
    .replace(/^[\s,;:|·-]+|[\s,;:|·-]+$/g, "");
export const isContact = (line: string) =>
  line.search(HANDLE) >= 0 || line.search(PHONE) >= 0 || /whats?app|instagram/i.test(line);

/** The value most of the text agrees on; two that are said equally often leave it open. */
function most(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
  return first && first[1] !== second?.[1] ? first[0] : "";
}

/** Also of a small JSON file: `"whatsapp": "+994 ..."` is read as a labelled line. */
export function storeFacts(raw: string): StoreFacts {
  const facts = { ...NO_FACTS };
  const lines = raw
    .slice(0, 50_000)
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s{["]+|[\s}\],"]+$/g, "").replace(/"\s*:\s*"?/, ": "))
    .filter(Boolean);
  const handles: string[] = [];
  const phones: string[] = [];
  const named: string[] = [];
  for (const line of lines) {
    for (const m of line.matchAll(HANDLE)) {
      const handle = parseInstagram(`@${(m[1] ?? m[2]).replace(/\.+$/, "")}`);
      if (handle && !["p", "reel", "reels", "explore", "stories"].includes(handle))
        handles.push(handle);
    }
    for (const [m] of line.matchAll(PHONE)) {
      const phone = normalizePhone(m);
      if (phone) (/whats?app/i.test(line) ? named : phones).push(phone);
    }
    for (const [field, label] of LABELLED) {
      const m = label.exec(fold(line));
      if (m && !facts[field]) facts[field] = line.slice(m[0].length).trim();
    }
  }
  const lower = most(handles.map((h) => h.toLowerCase()));
  const handle = handles.find((h) => h.toLowerCase() === lower);
  facts.instagram = handle ? `@${handle}` : "";
  facts.whatsapp = most(named) || most(phones);
  if (!facts.address) {
    const line = lines.map(contactless).find((l) => l.length <= 200 && PLACE.test(fold(l)));
    facts.address = line ?? "";
  }
  const place = `${facts.city}\n${facts.address}`;
  facts.city = CITIES.find((c) => new RegExp(`(?<!\\p{L})${c}(?!\\p{L})`, "u").test(place)) ?? "";
  if (facts.name.length < 2 || facts.name.length > 80) facts.name = "";
  if (facts.address.length > 200) facts.address = "";
  return facts;
}

/** "01 Üzük", "2. Sırğa": the number of a piece and its name; not "585 əyar" or "5 məhsul". */
const HEADING = /^(?:№\s*)?(\d{1,2})(?:[.)]\s*|\s+[-–—]?\s*)(?=\p{Lu}|["«“])(.{3,120})$/u;
export function heading(line: string): { ref: string; name: string } | null {
  const m = HEADING.exec(line.trim());
  return m && !/\d\s*(?:azn|manat|₼)/iu.test(m[2])
    ? { ref: m[1].padStart(2, "0"), name: m[2].trim() }
    : null;
}

/** A ring or a necklace of no said kind belongs to the group itself. */
const GROUPS: [string, RegExp][] = [
  ["uzukler", /(?<!\p{L})uzu[ky]|(?<!\p{L})rings?(?!\p{L})|кольц/u],
  ["boyunbagilar", /boyunbag|(?<!\p{L})sep(?:i|ler)?(?!\p{L})|necklace|колье|ожерель/u],
];

/** The cells of one piece from free text. `options` are those of a store that sells everything. */
export function productCells(raw: string, options: ChatOptions): ProductCells & { ref: string } {
  const lines = raw.slice(0, 1500).split("\n");
  const at = lines.findIndex((l) => heading(l));
  const head = at >= 0 ? heading(lines[at])! : null;
  if (head) lines.splice(0, lines.length, head.name, ...lines.filter((_, i) => i !== at));
  const text = lines.join("\n");
  const read = readMessage(text, options);
  const title = head?.name ?? read.name ?? "";
  const plain = fold(title);
  return {
    ...NO_CELLS,
    ref: head?.ref ?? "",
    nameAz: title.slice(0, 160),
    descriptionAz: read.description && read.description !== title ? read.description : "",
    category: read.category ?? GROUPS.find(([, word]) => word.test(plain))?.[0] ?? "",
    metal: read.metal ?? "",
    material: read.metal ? "" : (read.material ?? ""),
    fineness: String(
      (read.metal &&
        finenessesOf(read.metal, options).find((f) => f.value === read.fineness)?.fineness) ||
        "",
    ),
    weightGrams: read.weight ?? "",
    size: read.size ?? "",
    price: read.price ?? "",
  };
}

export const saysSomething = (c: ProductCells) =>
  Boolean(c.price || c.weightGrams || c.metal || c.material || c.category);
