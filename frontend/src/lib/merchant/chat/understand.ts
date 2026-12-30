import type { FashionMaterial, MetalType } from "@/types/api";
import type { ProductAudience, SellerKind } from "@/types/merchant";
import { fold, readProductText, surelyFashion } from "@/lib/merchant/autofill";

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

/** Not a size in front of "ölçü": "çəki 12 ölçü 17", "kod 12 ölçü 17". */
const OTHER_NUMBER = String.raw`(?<!(?<!\p{L})(?:çəki|ceki|qiymət|qiymet|weight|price|вес|цена|kod|code|model|код|модель|art|арт|№)\p{L}{0,4}[ \t]{0,3}:?[ \t]{0,3})`;
/** "17 ölçü 1 250 azn", "17 ölçülü 12 500 azn". */
const PRICE_AFTER_SIZE = new RegExp(
  String.raw`(?<![\d.,])${OTHER_NUMBER}(\d{2}(?:[.,]\d)? ?(?:(?:ölçü|olcu)(?:lü|sü|lu|su)?|размера?|size)) (?=\d{1,3} \d{3}(?:[.,]\d{1,2})?\s?(?:azn|manat|ман|₼))`,
  "giu",
);

/** Everyday spellings the product reader does not know: "eyyar", "450 man". */
const tidy = (text: string) =>
  text
    // Runs of any kind of space (also of a text kept on the server): the patterns below are slow on them.
    .replace(/[^\S\n]{2,}/gu, " ")
    .replace(GREETING, "")
    .replace(/(?<!\p{L})(?:əyyar|eyyar|eyar|əyər)(?=\p{L}{0,4}(?!\p{L}))/giu, "əyar")
    .replace(/(\d)\s?man(?![\p{L}.])/giu, "$1 manat")
    // "çəkisi 3,2", "qiyməti 450": the reader knows the plain word.
    .replace(/(?<!\p{L})(çəki|ceki|qiymət|qiymet)(?:si|sı|i|ı)\s*(?=[:\d])/giu, "$1 ")
    // "585 çəki 5 qram": without a comma the unit would look like it belongs to the 585.
    .replace(
      /(\d\p{L}{0,5}) (?=(?:çəki|ceki|qiymət|qiymet|вес|цена|weight|price)(?!\p{L}))/giu,
      "$1, ",
    )
    // "17 ölçü 1 250 azn": the price is a number of its own.
    .replace(PRICE_AFTER_SIZE, "$1, ")
    // "11.00 qr qaş 0.30 karat": the weight is the piece's, the carats are the stone's.
    .replace(
      /(\d(?:\s?(?:qram|qr|gr|q|g))?) (?=(?:qaş|qas|daş|das|brilyant)\p{L}{0,4}\s?:?\s?\d{1,3}(?:[.,]\d{1,3})?\s?(?:ct|karat|kr)(?!\p{L}))/giu,
      "$1, ",
    );

/** "4,00 və 5,29 q", "4.00/5.29 qr", "çəkisi 4 və 5,29": a pair weighed one by one. Which number is wanted is asked. */
const ONE_WEIGHT = String.raw`(?:\d{1,2}|\d{1,4}[.,]\d{1,3})`;
const GRAMS = String.raw`\s?(?:qram|gram|qr|gr|q|g|грамм?|гр|г)(?!\p{L})`;
const DECIMAL = String.raw`\d{1,4}[.,]\d{1,3}`;
const TWO = String.raw`(?<![\d.,])(?:${ONE_WEIGHT}(?:${GRAMS})?\s*(?:(?:ve|and|и)\s|[+/&])\s*${ONE_WEIGHT}|${DECIMAL}\s+${DECIMAL})`;
const TWO_WEIGHTS = new RegExp(
  String.raw`(?<!(?:olcu\p{L}{0,3}|size|размер)\s*:?\s*)${TWO}${GRAMS}|(?:ceki\p{L}{0,3}|weight|вес)\s*:?\s*${TWO}(?![\d.,]|\s*(?:azn|manat))`,
  "u",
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

/** Words of names in Azerbaijani typed on a keyboard without its letters (#619). */
const LETTERS: Record<string, string> = Object.fromEntries(
  (
    "yaşıl qırmızı sarı ağ göy çəhrayı daş daşlı daşlar qaş qaşlı dəst dəsti üzük üzüyü sırğa sırğası zəncir zənciri " +
    "asqı asqısı boyunbağı bilərzik broş qızıl gümüş nişan uşaq kişi qadın ürək ürəkli gül güllü çiçək çiçəkli " +
    "kəpənək kəpənəkli zümrüd zümrüdlü"
  )
    .split(" ")
    .map((word) => [fold(word), word]),
);
/** "Yasil dasli dest" as it is written; a name that has any of these letters is left as the store wrote it. */
const withLetters = (name: string) =>
  /[əıöüğşçİ]/iu.test(name.replace(/i/giu, ""))
    ? name
    : name.replace(/\p{L}+/gu, (word) => {
        const known = LETTERS[word.toLowerCase()];
        if (!known) return word;
        return /^\p{Lu}/u.test(word)
          ? known.charAt(0).toLocaleUpperCase("az") + known.slice(1)
          : known;
      });

const PIECE =
  /uzu[ky]|sirga|zencir|asqi|qolba[qg]|bilerzi|boyunbag|kulon|(?<!\p{L})bros|(?<!\p{L})dest(?!ek)|zaponka|xalxal|alyans|bros|ring|necklace|chain|pendant|bracelet|brooch|cuff|anklet|кольц|серьг|серег|цеп|подвес|кулон|браслет|колье|брош|запонк|комплект/u;
/** Whether the words name a piece of jewellery. */
export const namesPiece = (text: string) => PIECE.test(fold(text));

const STONE =
  /brilyant|almaz|zumrud|yaqut|sapfir|mirvari|diamond|emerald|ruby|sapphire|pearl|бриллиант|алмаз|изумруд|рубин|сапфир|жемчуг|(?<!\p{L})(?:qas|das)(?:l[iu]|i|lar\p{L}*)?(?!\p{L})|\d\s?ct(?!\p{L})/u;
export const namesStone = (text: string) => STONE.test(fold(text));

const SIZE_WORD = String.raw`(?:olcu\p{L}{0,3}|size|размер\p{L}{0,2})`;
const OTHER_UNIT = String.raw`\s*(?:mm|cm|sm|мм|см|azn|manat|ман|₼|(?:qram|gram|qr|gr|q|g|гр|г)(?!\p{L}))`;
/** Not a size: millimetres, a weight or a price ("17 ölçü 45 azn"), or the first of several ("ölçü 16, 17"). */
const SIZE_END = String.raw`(?!\d|[.,]\d|${OTHER_UNIT}|\s?(?:[,\-/]|ve|and|и)\s?\d{2}(?!\d|[.,]\d|${OTHER_UNIT}))`;
const SIZE_NUMBER = String.raw`(\d{1,2})(?:[.,](\d))?`;
/** "ölçü 17" */
const SIZE = new RegExp(String.raw`${SIZE_WORD}\s*[:\-]?\s*${SIZE_NUMBER}${SIZE_END}`, "u");
/**
 * "17 ölçü" (#730), on one line. Two digits: "3 ölçü" counts the sizes. Not the weight or the price in front of the
 * word ("çəki 12 ölçü yoxdur"), not one of several ("16, 17 ölçü"), and not when a length or a size of its own
 * follows on the line ("95 ölçü 45 sm", #731): only a price, a weight, carats, a count or a longer number may (#734).
 */
const SIZE_BEFORE = new RegExp(
  String.raw`(?<![\d.,])(?<!(?<![\d.,])\d{2}\s?(?:[,\-/]|ve|and|и)\s?)${OTHER_NUMBER}(\d{2})(?:[.,](\d))?[ \t]?(?:olcu(?:su|lu)?|size|размера?)(?!\p{L})(?![ \t]*(?:var|yox|есть|нет))(?![ \t]*[:\-]?[ \t]*(?!\d \d{3}\s?(?:azn|manat|ман|₼))\d{1,2}(?!\d)(?!(?:[.,]\d{1,3})?[ \t]*(?:azn|manat|ман|₼|(?:karat|карат|ct|eded|dene|pcs|шт|brilyant|бриллиант|qas|das)\p{L}{0,4}(?!\p{L})|(?:qram|gram|qr|gr|q|g|гр|г)(?!\p{L}))))`,
  "u",
);
/** Runs of digits as long as a phone or a tax number. */
export const LONG_NUMBER = /\+?\d(?:[\s()-]{0,3}\d){8,}/g;

/** "Yaşıl daşlı dəst: kulon, sırğa, üzük": the pieces of a set belong to its name. */
const SET_LIST = /^\s*([^,;:(\n\d]{3,60}(?::|\()\s*([^.;:()\n\d]{3,90})\)?)/u;
function setName(text: string): string | null {
  const m = SET_LIST.exec(text);
  const pieces = m?.[2].split(/,|\s(?:və|ve|and|и)\s/u).filter((p) => p.trim()) ?? [];
  return pieces.length > 1 && pieces.every(namesPiece) ? m![1].replace(/[\s,]+$/u, "") : null;
}

/** Steel or another base metal as what the piece is made of, not its box, pin or colour. */
const BASE_METAL =
  /(?<!\p{L})(?:polad|latun|bijuteri\p{L}*|stainless|steel|brass|бижутери\p{L}*|латун\p{L}*|сталь\p{L}*)(?!\p{L}*\s+(?:qutu|iyne|qifil|qarmaq|reng|deyil|box|clasp|pin|colou?r))/u;
/** Steel said to be stainless; "polad" alone leaves the choice to the store (#619). */
const STAINLESS = /paslanma|stainless|нержав|\b316l?\b/u;
/** "iki rəngi var": a remark next to the price is for the buyer (#619). */
const REMARK =
  /(?:^|[,.;\n])\s*((?:[^\s,.;\n]{1,20}\s){0,3}(?:rəng|reng|ölçü|olcu)\p{L}{0,6}\s(?:də\s|de\s)?(?:var|mövcuddur|movcuddur)(?:dır|dir)?)(?=\s*(?:$|[,.;\n]))/iu;
const PRECIOUS_WORD = /qizil|gumus|platin|palladi|gold|silver|золот|серебр|платин|паллади/u;

/** Said about every piece: "hamısı 925 əyardır". */
export const saysAll = (raw: string) =>
  /^(?:hamisi\p{L}*|butun\p{L}*|all|все|всё)(?!\p{L})/u.test(fold(raw).trim());

const NAME_LABEL = /(?:^|\n)\s*(?:adı|ad|name|название|имя)\s*(?::|-|—)\s*([^\n]{3,120})/iu;

/** Second line of a prepared product's text (`SampleTakeOver.text`): its category by the address, in any language. */
const PREPARED = /^[^\n]+\nKateqoriya: ([a-z0-9-]+)(?=\n|$)/u;

/** What a message says; only fields it clearly states are there. */
export function readMessage(raw: string, options: ChatOptions): Partial<ChatValues> {
  const text = tidy(raw);
  const read = readProductText(text, options);
  // The text of a prepared product (#737) names each value in a line of its own, so its description cannot change them.
  const prepared = PREPARED.test(text);
  if (prepared) {
    const metal = /\n(Metal: [^\n]+)/u.exec(text);
    const { metal: named, fineness } = metal
      ? readProductText(metal[1], options)
      : { metal: undefined, fineness: undefined };
    if (named || /\nMaterial: /u.test(text)) Object.assign(read, { metal: named, fineness });
  }
  const out: Partial<ChatValues> = {};
  // A category written exactly as the site names it, e.g. "Digər üzüklər" in the text kept with a photo.
  const parts = fold(text)
    .split(/[,\n]/u)
    .map((p) => p.trim());
  const exact = options.categories.find(
    (c) => parts.includes(fold(c.label)) || (prepared && c.value === PREPARED.exec(text)![1]),
  )?.value;
  // "Kateqoriya: uzukler" has kinds of rings under it: the chat asks which, the words are no better.
  const category = exact ?? (prepared ? undefined : read.category);
  if (category) out.category = category;
  const fashion = options.sellerKind === "FASHION";
  if (read.metal && !fashion) {
    out.metal = read.metal;
    out.kind = "PRECIOUS";
    if (read.fineness) out.fineness = read.fineness;
  }
  // The site's own names, as the text kept with a photo has them; "Digər material" is no word the reader knows. What may
  // be the stone of a gold piece counts only after "Material:".
  const chosen = read.metal
    ? undefined
    : options.materials.find(({ value, label }) => {
        const name = fold(label);
        return (
          parts.includes(`material: ${name}`) ||
          ((fashion || value === "OTHER" || surelyFashion(value)) && parts.includes(name))
        );
      })?.value;
  const said =
    read.material && (fashion || surelyFashion(read.material)) ? read.material : undefined;
  const material = chosen ?? said;
  if (material && options.sellerKind !== "PRECIOUS") {
    if (material !== "STAINLESS_STEEL" || STAINLESS.test(fold(text))) out.material = material;
    out.kind = "FASHION";
  }
  // "muncuqlu sırğa, polad": the material is the seller's choice, but it is no precious metal.
  if (options.sellerKind === "MIXED" && !out.kind) {
    const plain = fold(text);
    if (BASE_METAL.test(plain) && !PRECIOUS_WORD.test(plain)) out.kind = "FASHION";
  }
  if (read.weight && !TWO_WEIGHTS.test(fold(text))) out.weight = read.weight;
  if (read.price) out.price = read.price;
  // "qiyməti WhatsApp-da" is a word to the buyer or to the bot, not about the piece.
  if (read.description && !/whats?app|qiymet|direct|цен[аыу]/u.test(fold(read.description)))
    out.description = read.description;
  const remark = out.description ? null : REMARK.exec(text)?.[1].trim();
  if (remark) out.description = remark.charAt(0).toLocaleUpperCase("az") + remark.slice(1);
  const size = SIZE_BEFORE.exec(fold(text)) ?? SIZE.exec(fold(text));
  if (size) out.size = size[1] + (size[2] ? `.${size[2]}` : "");
  const label = NAME_LABEL.exec(text);
  if (label) {
    // A phone number is never part of the name.
    const name = label[1]
      .replace(LONG_NUMBER, "")
      .replace(/[\s,;:–-]+$/u, "")
      .trim();
    if (name.length >= 3) out.name = withLetters(name);
  } else if (setName(text)) out.name = withLetters(foundName(setName(text)!));
  // "çəkisi bir az çoxdur" also looks like a name: a name found by itself has to name the piece.
  else if (read.name && namesPiece(read.name)) out.name = withLetters(foundName(read.name));
  return out;
}

/** A text that names steel in a store of precious metals, or gold in a bijouterie one: said, never filled in. */
export function namesOtherKind(raw: string, options: ChatOptions): "PRECIOUS" | "FASHION" | null {
  if (options.sellerKind === "MIXED") return null;
  const read = readProductText(tidy(raw), options);
  if (options.sellerKind === "PRECIOUS")
    return read.material && surelyFashion(read.material) && !read.metal ? "FASHION" : null;
  return read.metal ? "PRECIOUS" : null;
}

/** "qiymət 480", "480 azn": nothing but the price, so it may replace the one that is there. */
const ONLY_PRICE = /(?<!\p{L})(?:qiymet|price|цен)|^\s*\d[\d\s.,]*(?:azn|manat|манат|₼)?[\s.!]*$/u;
export const statesPrice = (raw: string) => ONLY_PRICE.test(fold(tidy(raw)));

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

const NOT_FINENESS =
  /\d\s?(?:azn|manat|манат|₼|qram|gram|qr|gr|q|g|гр|г)(?!\p{L})|(?<!\p{L})(?:deyil|not|не)(?!\p{L})/u;

/**
 * A fineness said before the metal was known ("alyans cüt 585"): the one bare number of the text that this metal can
 * have. A number with a unit or after a word such as "qiymət", "ölçü" is something else.
 */
export function finenessSaid(said: string, metal: string, options: ChatOptions): string | null {
  const text = fold(tidy(said));
  const priced = Boolean(readMessage(said, options).price);
  const found = new Set<string>();
  for (const m of text.matchAll(/(?<![\d.,+])(\d{3})(?!\d|[.,]\d)/gu)) {
    // Only what belongs to this number: "585, 450 azn" is a fineness and a price.
    if (NOT_FINENESS.test(text.slice(m.index, m.index + 14).split(/[,;\n]/u)[0])) continue;
    if (
      /(?:qiymet|ceki|olcu|model|kod|№|цена|вес|price|weight|size)\p{L}*\s*:?\s*$/u.test(
        text.slice(0, m.index),
      )
    )
      continue;
    const line = text.slice(text.lastIndexOf("\n", m.index) + 1, m.index);
    // After other numbers, or before more words ("750 ədəd", "750-yə verirəm"), it may count or cost something.
    if (
      /\d/.test(line) ||
      !/^\s*(?:$|\n|[,;.]|\d(?!\d\d\s*(?:$|[,;\n])))/u.test(text.slice(m.index + 3))
    )
      continue;
    // 750 is a price as often as a fineness.
    if (m[1] === "750" && !priced) continue;
    const option = finenessesOf(metal, options).find((f) => f.fineness === Number(m[1]));
    if (option) found.add(option.value);
  }
  return found.size === 1 ? [...found][0] : null;
}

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
      // "585" without a unit is more likely the fineness that was asked before: it is offered, not taken.
      if (v && /^\d{3}$/.test(plain) && options.finenesses.some((f) => f.fineness === Number(v)))
        return null;
      return v && Number(v) <= 10_000 ? { ...read, weight: v } : null;
    }
    case "price": {
      const v = bareNumber(text, /\s*(?:azn|manat|манат|₼)\.?$/u, 2);
      return v && Number(v) <= 10_000_000 ? { ...read, price: v } : null;
    }
    case "fineness": {
      // "750di", "18 ayar", "möhürdə 750 yazılıb": the only number of the answer, unless it is money or grams.
      const numbers = plain.match(/\d+(?:[.,]\d+)?/gu) ?? [];
      if (numbers.length !== 1 || !/^\d{1,3}$/.test(numbers[0]) || NOT_FINENESS.test(plain))
        return null;
      const n = numbers[0];
      const wanted = KARAT[n] && values.metal === "GOLD" ? KARAT[n] : Number(n);
      const found = finenessesOf(values.metal, options).find((f) => f.fineness === wanted);
      return found ? { ...read, fineness: found.value } : null;
    }
    case "metal":
      return null;
    case "category":
      return byLabel(plain, options.categories, (value) => ({ ...read, category: value }));
    case "material": {
      // The name as the site writes it, else as people say it in any of the three languages (#640).
      const answer = (value: FashionMaterial) =>
        ({ ...read, material: value, kind: "FASHION" }) as const;
      const { material: said, metal } = readProductText(text, options);
      // "qızıl" is not the beginning of "Qızıl suyu".
      if (metal && !options.materials.some((m) => fold(m.label) === plain)) return null;
      return byLabel(plain, options.materials, answer) ?? (said ? answer(said) : null);
    }
    case "name":
      // Any words but a price, a weight or a phone number.
      return text.length >= 3 &&
        text.length <= 120 &&
        /\p{L}{2}/u.test(text) &&
        !/\d{5}/.test(text) &&
        !read.price &&
        !read.weight &&
        !text.includes("\n")
        ? { ...read, name: withLetters(text) }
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
export const isLater = says(
  "sonra|kec|(?:(?:cek|qiymet|eyar)\\p{L}*\\s+)?(?:sonra\\s+)?(?:yazaram|deyerem|yazacam|deyecem)|razilasma(?:\\s+yolu)?(?:\\s+ile)?|later|skip|потом|позже|пропустить",
);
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
  const found = [...text.matchAll(/(?<![\d.,+])\d{1,6}(?:[.,]\d{1,3})?(?!\d|[.,]\d|\s?[k%])/gu)]
    .map((m) => m[0].replace(",", "."))
    .filter((n) => Number(n) > 0 && !known.has(Number(n)));
  return [...new Set(found)].slice(0, 3);
}
