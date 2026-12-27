import type { FashionMaterial, MetalType } from "@/types/api";
import type { ProductAudience, SellerKind } from "@/types/merchant";
import { fold, readProductText } from "@/lib/merchant/autofill";

/**
 * What a chat message says about a piece (#611). The product text itself is read by `readProductText`, as in the
 * product form and the PDF import; here is only what a chat needs besides: a bare "3,2" as the answer to a question,
 * corrections, "bilmirəm", several pieces in one message. Plain rules, no AI: what is not clear stays empty.
 */

/** Longest message; also keeps every pattern cheap. */
export const MESSAGE_MAX = 1000;

export type ChatOptions = {
  sellerKind: SellerKind;
  categories: { value: string; label: string; audience?: ProductAudience }[];
  finenesses: { value: string; label: string; metal: MetalType; fineness: number }[];
  /** Bijouterie materials with their names in the page's language. */
  materials: { value: FashionMaterial; label: string }[];
};

/** All as the product form holds them: strings, "" when not known. */
export type ChatValues = {
  category: string;
  /** Chosen by the store, by the metal or by the material; "" while a MIXED store has not said. */
  kind: "PRECIOUS" | "FASHION" | "";
  metal: MetalType | "";
  material: FashionMaterial | "";
  fineness: string;
  weight: string;
  price: string;
  name: string;
  size: string;
  description: string;
};

/** What the bot asks for, in this order. */
export const FIELDS = [
  "category",
  "metal",
  "material",
  "fineness",
  "weight",
  "price",
  "name",
] as const;
export type ChatField = (typeof FIELDS)[number];

export const EMPTY_VALUES: ChatValues = Object.freeze({
  category: "",
  kind: "",
  metal: "",
  material: "",
  fineness: "",
  weight: "",
  price: "",
  name: "",
  size: "",
  description: "",
}) as ChatValues;

const GREETING =
  /^\s*(?:salam(?:\s+(?:əleykum|eleykum))?|sabahınız xeyir|hello|hi|здравствуйте|привет)(?!\p{L})[\s,.!-]*/iu;
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069]/g;

/** The message as it is read and shown: cut, without control characters and long runs of spaces. */
export const cleanMessage = (text: string) =>
  text
    .slice(0, MESSAGE_MAX)
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, " ")
    .replace(/[ \u00a0]{2,}/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();

/** Everyday spellings the product reader does not know: "eyyar", "450 man". */
const tidy = (text: string) =>
  text
    .replace(GREETING, "")
    .replace(/(?<!\p{L})(?:əyyar|eyyar|eyar|əyər)(?=\p{L}{0,4}(?!\p{L}))/giu, "əyar")
    .replace(/(\d)\s?man(?![\p{L}.])/giu, "$1 manat")
    // "çəkisi 3,2", "qiyməti 450": the reader knows the plain word.
    .replace(/(?<!\p{L})(çəki|ceki|qiymət|qiymet)(?:si|sı|i|ı)\s*(?=[:\d])/giu, "$1 ")
    // "585 çəki 5 qram": without a comma the unit would look like it belongs to the 585.
    .replace(
      /(\d\p{L}{0,5}) (?=(?:çəki|ceki|qiymət|qiymet|вес|цена|weight|price)(?!\p{L}))/giu,
      "$1, ",
    );

/** A name found by itself: numbers that trail it are data, and it starts with a capital. */
function foundName(name: string): string {
  const text = name
    .replace(/(?:[\s,;]+\d[\d.,]{0,9}){1,4}$/u, "")
    .replace(/\s+(?:əyar|проб)\p{L}{0,3}$/iu, "")
    .trim();
  // "i" has two capitals (İ, I) and the language of the name is not known.
  return /^i/.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

const PIECE =
  /uzu[ky]|sirga|zencir|asqi|qolba[qg]|bilerzi|boyunbag|(?<!\p{L})bros|(?<!\p{L})dest(?!ek)|zaponka|xalxal|alyans|bros|ring|necklace|chain|pendant|bracelet|brooch|cuff|anklet|кольц|серьг|серег|цеп|подвес|кулон|браслет|колье|брош|запонк|комплект/u;
/** Whether the words name a piece of jewellery. */
export const namesPiece = (text: string) => PIECE.test(fold(text));

const STONE =
  /brilyant|almaz|zumrud|yaqut|sapfir|mirvari|diamond|emerald|ruby|sapphire|pearl|бриллиант|алмаз|изумруд|рубин|сапфир|жемчуг/u;
export const namesStone = (text: string) => STONE.test(fold(text));

const SIZE =
  /(?:olcu\p{L}{0,3}|size|размер\p{L}{0,2})\s*[:\-]?\s*(\d{1,2})(?:[.,](\d))?(?![\d.,]|\s*(?:mm|cm|sm|мм|см))/u;
const NAME_LABEL = /(?:^|\n)\s*(?:adı|ad|name|название|имя)\s*(?::|-|—)\s*([^\n]{3,120})/iu;

/** What a message says; only fields it clearly states are there. */
export function readMessage(raw: string, options: ChatOptions): Partial<ChatValues> {
  const text = tidy(raw);
  const read = readProductText(text, options);
  const out: Partial<ChatValues> = {};
  // A category written exactly as the site names it, e.g. "Digər üzüklər" in the text kept with a photo.
  const parts = fold(text)
    .split(/[,\n]/u)
    .map((p) => p.trim());
  const exact = options.categories.find((c) => parts.includes(fold(c.label)))?.value;
  if (exact ?? read.category) out.category = exact ?? read.category!;
  const fashion = options.sellerKind === "FASHION";
  if (read.metal && !fashion) {
    out.metal = read.metal;
    out.kind = "PRECIOUS";
    if (read.fineness) out.fineness = read.fineness;
  }
  if (read.material && options.sellerKind !== "PRECIOUS") {
    out.material = read.material;
    out.kind = "FASHION";
  }
  if (read.weight) out.weight = read.weight;
  if (read.price) out.price = read.price;
  if (read.description) out.description = read.description;
  const size = SIZE.exec(fold(text));
  if (size) out.size = size[1] + (size[2] ? `.${size[2]}` : "");
  const label = NAME_LABEL.exec(text);
  if (label) out.name = label[1].trim();
  // "çəkisi bir az çoxdur" also looks like a name: a name found by itself has to name the piece.
  else if (read.name && namesPiece(read.name)) out.name = foundName(read.name);
  return out;
}

/** A text that names steel in a store of precious metals, or gold in a bijouterie one: said, never filled in. */
export function namesOtherKind(raw: string, options: ChatOptions): "PRECIOUS" | "FASHION" | null {
  if (options.sellerKind === "MIXED") return null;
  const read = readProductText(tidy(raw), options);
  if (options.sellerKind === "PRECIOUS") return read.material && !read.metal ? "FASHION" : null;
  return read.metal ? "PRECIOUS" : null;
}

export const labelsName = (raw: string) => NAME_LABEL.test(tidy(raw));

const NUMBER = /^(\d{1,3}(?:[ \u00a0]\d{3})+|\d{1,8})(?:[.,](\d{1,3}))?$/u;

/** "3,2", "3.2 q", "1 250 azn": one number, with or without its own unit; null for anything else. */
function bareNumber(text: string, unit: RegExp, decimals: number): string | null {
  const m = NUMBER.exec(fold(text).replace(unit, "").trim());
  if (!m || (m[2] && m[2].length > decimals)) return null;
  const value = m[1].replace(/[ \u00a0]/g, "") + (m[2] ? `.${m[2]}` : "");
  return Number(value) > 0 ? value : null;
}

const KARAT: Record<string, number> = { 9: 375, 14: 585, 18: 750, 22: 916, 24: 999 };

/** The kinds of piece a plain word leaves open ("üzük": engagement, wedding or other rings), by category slug. */
const LOOSE_PIECES: [RegExp, RegExp][] = [
  [/uzu[ky]|(?<!\p{L})rings?(?!\p{L})|кольц/u, /uzuk/],
  [/boyunbag|necklace|колье|ожерель/u, /boyunbag|zencir|asqi/],
  [/qolba[qg]|bilerzi|bracelet|браслет/u, /qolbaq/],
];
/** The categories a text leaves to choose from, or all of them. */
export function categoriesFor(text: string, options: ChatOptions) {
  const plain = fold(text);
  const slugs = LOOSE_PIECES.find(([word]) => word.test(plain))?.[1];
  const some = slugs ? options.categories.filter((c) => slugs.test(c.value)) : [];
  return some.length > 0 ? some : options.categories;
}

/** The finenesses a piece of this metal may have. */
export const finenessesOf = (metal: string, options: ChatOptions) =>
  options.finenesses.filter((f) => f.metal === metal);

/** The answer to a question about one field, or null when it is not one. */
export function readAnswer(
  field: ChatField,
  raw: string,
  values: ChatValues,
  options: ChatOptions,
): Partial<ChatValues> | null {
  const text = tidy(raw).trim();
  const read = readMessage(text, options);
  if (read[field]) return read;
  const plain = fold(text).trim();
  switch (field) {
    case "weight": {
      const v = bareNumber(text, /\s*(?:qram|gram|qr|gr|q|g|гр|г)\.?$/u, 3);
      return v && Number(v) <= 10_000 ? { ...read, weight: v } : null;
    }
    case "price": {
      const v = bareNumber(text, /\s*(?:azn|manat|манат|₼)\.?$/u, 2);
      return v && Number(v) <= 10_000_000 ? { ...read, price: v } : null;
    }
    case "fineness": {
      const m = /^(\d{1,3})\s?(?:k|kt|karat|карат|eyar\p{L}{0,3}|proba|проба)?$/u.exec(plain);
      const wanted = m && (KARAT[m[1]] && values.metal === "GOLD" ? KARAT[m[1]] : Number(m[1]));
      const found = finenessesOf(values.metal, options).find((f) => f.fineness === wanted);
      return found ? { ...read, fineness: found.value } : null;
    }
    case "metal":
      return null;
    case "category":
      return byLabel(plain, options.categories, (value) => ({ ...read, category: value }));
    case "material":
      return byLabel(plain, options.materials, (value) => ({
        ...read,
        material: value,
        kind: "FASHION",
      }));
    case "name":
      // Any words but a price, a weight or a phone number.
      return text.length >= 3 &&
        text.length <= 120 &&
        /\p{L}{2}/u.test(text) &&
        !/\d{5}/.test(text) &&
        !read.price &&
        !read.weight &&
        !text.includes("\n")
        ? { ...read, name: text }
        : null;
  }
}

/** The one option whose name is what was written ("asqı" for "Asqılar"). */
function byLabel<T extends string>(
  plain: string,
  options: { value: T; label: string }[],
  answer: (value: T) => Partial<ChatValues>,
): Partial<ChatValues> | null {
  if (plain.length < 3) return null;
  const found = options.filter((o) => {
    const label = fold(o.label);
    return label === plain || (plain.length >= 4 && label.startsWith(plain));
  });
  return found.length === 1 ? answer(found[0].value) : null;
}

const CORRECTION =
  /^\s*(?:yox|xeyr|yanlış(?:dır)?|səhvdir|səhv|düzəliş|düzəlt|нет|неправильно|исправь|no|wrong|correction)(?!\p{L})[\s,.:!-]*/iu;

/** "yox, qiymət 480": the rest, and that it corrects something. */
export function correction(text: string): { corrects: boolean; text: string } {
  const m = CORRECTION.exec(text);
  return m ? { corrects: true, text: text.slice(m[0].length) } : { corrects: false, text };
}

const says = (words: string) => {
  const pattern = new RegExp(`^(?:${words})[.!]*$`, "u");
  return (text: string) => pattern.test(fold(text).trim());
};
export const isDone = says(
  "bitdi|bitirdim|vessalam|tamamdir bitdi|hamisi budur|bu qeder|done|finished|that'?s all|готово|все|всё|конец",
);
export const isUnknown = says(
  "bilmirem|bilmirem ki|yadimda deyil|deye bilmerem|i don'?t know|dont know|not sure|не знаю|не помню",
);
export const isLater = says("sonra|sonra yazaram|kec|later|skip|потом|позже|пропустить");
export const isKeep = says(
  "saxla|bele saxla|qalsin|bele qalsin|keep|keep it|оставь|оставить|пусть останется",
);
export const isFix = says("duzelis|duzelisdir|duzelt|fix|correction|исправление|исправь");
export const isYes = says("beli|he|hee|oldu|yes|ok|okay|yep|да|ага|хорошо");
export const isNo = says("xeyr|yox|no|nope|нет");
export const isSame = says(
  "eyni|eynidir|eyni mehsul|eyni mehsuldur|bir mehsul|bir mehsuldur|same|одно|одно изделие|одинаковые",
);
export const isSeparate = says(
  "ayri|ayri[- ]ayri|ayri mehsullar|muxtelif|ferqli|yeni|yeni mehsul|separate|different|new|разные|новое",
);

/**
 * The lines of a message that describe different pieces: each names a piece and says its price or weight. One piece
 * told on several lines gives a single part.
 */
export function splitPieces(text: string, options: ChatOptions): string[] {
  const parts = text.split(/\n|;\s/u).filter((line) => {
    if (!namesPiece(line)) return false;
    const read = readMessage(line, options);
    return Boolean(read.price || read.weight);
  });
  return parts.length > 1 ? parts : [text];
}

/** Numbers without a unit the reader could not place, offered as answers to tap; never taken by themselves. */
export function looseNumbers(
  raw: string,
  taken: Partial<ChatValues>,
  options: ChatOptions,
): string[] {
  const text = fold(tidy(raw));
  const known = new Set(
    [
      taken.weight,
      taken.price,
      taken.size,
      options.finenesses.find((f) => f.value === taken.fineness)?.fineness,
    ]
      .filter(Boolean)
      .map(Number),
  );
  const found = [...text.matchAll(/(?<![\d.,+])\d{1,6}(?:[.,]\d{1,3})?(?![\d.,]|\s?[k%])/gu)]
    .map((m) => m[0].replace(",", "."))
    .filter((n) => Number(n) > 0 && !known.has(Number(n)));
  return [...new Set(found)].slice(0, 3);
}
