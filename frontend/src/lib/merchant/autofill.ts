import type { MetalMaterial, MetalType } from "@/types/api";

/**
 * Reads a product's text (a catalog PDF page, later also the text of a photo) and suggests the
 * product form fields: name, category, metal, fineness, weight, price and description. Plain
 * rules, no AI and no network: Azerbaijani, English and Russian words, "585", "14K", "4,2 q",
 * "1 250 AZN". Only suggestions: the seller sees every field in the form and confirms or changes
 * it; a field the text does not make clear stays empty rather than guessed.
 */

export type AutofillCategory = { value: string; label: string };
export type AutofillFineness = { value: string; metal: MetalType; fineness: number };

export type AutofillField =
  "name" | "category" | "metal" | "material" | "fineness" | "weight" | "price" | "description";

export type Autofill = {
  name: string | null;
  /** A category option value (slug); only leaf categories the form offers. */
  category: string | null;
  metal: MetalType | null;
  /** The metal of a bijouterie piece (steel, titanium ...), when the text names exactly one. */
  material: MetalMaterial | null;
  /** A fineness option value (id); always one of the chosen metal. */
  fineness: string | null;
  /** Grams as a decimal string with a dot, e.g. "4.2". */
  weight: string | null;
  /** Manat as a decimal string with a dot, e.g. "1250.50". */
  price: string | null;
  description: string | null;
};

const NAME_MIN = 3;
const NAME_MAX = 120;
const DESCRIPTION_MAX = 1000;

/** Lower case, Azerbaijani letters as ASCII (ə -> e, ı -> i, ...); Cyrillic stays. */
export function fold(text: string): string {
  return text
    .replace(/İ/g, "i")
    .toLowerCase()
    .replace(/ə/g, "e")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u");
}

/** Finenesses a leading 3-digit group may be: "585 450 AZN" is a fineness and a price, not 585450. */
const FINENESS_GROUP = "(?:375|583|585|750|875|916|925|950|999)";
// Numbers: "1 250,50", "1250.5", "4,2". A space or no-break space may group thousands, but never
// after a fineness ("585 450").
const NUM = String.raw`((?!${FINENESS_GROUP}[  ]\d{3}(?!\d))\d{1,3}(?:[  ]\d{3})+(?!\d)|\d+)(?:[.,](\d{1,3}))?`;
const CURRENCY = String.raw`(?:₼|azn|manat|man\.|манат)`;
const PRICE_AFTER = String.raw`(?<![\d.,])${NUM}\s*${CURRENCY}`;
const PRICE_BEFORE = String.raw`${CURRENCY}\s*${NUM}`;
const PRICE_LABEL = String.raw`(?:qiymet|price|цена|стоимость)\s*[:\-]?\s*${NUM}`;
const GRAM = String.raw`(?:qram|gram|qr|gr|q|g|гр|г)(?![\p{L}\p{N}])`;
const WEIGHT_UNIT = String.raw`(?<![\d.,])${NUM}\s*${GRAM}`;
const WEIGHT_LABEL = String.raw`(?:ceki|weight|вес|масса)\s*[:\-]?\s*${NUM}`;
const re = (source: string, flags = "") => new RegExp(source, `u${flags}`);
/** A number followed by a price, weight or size unit is never a fineness. */
const UNIT_AFTER = re(String.raw`^\s*(?:${CURRENCY}|${GRAM}|mm|sm|cm|мм|см|%)`);

/** Azerbaijani phone numbers (+994 50 585 12 34, 055 585 12 34) and other long digit runs. */
const PHONE = re(
  String.raw`(?:\+\s?994|(?<![\d.,])0)[\s-]?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?!\d)` +
    String.raw`|(?<![\d.,])\d{1,4}(?:[\s-]\d{2,4}){3,}(?!\d)`,
  "g",
);
/** "2025 г.", "2024 il": a year, not grams. */
const YEAR = re(
  String.raw`(?<![\d.,])(?:19|20)\d{2}\s*(?:г\.|год|ил|il|year|г)(?![\p{L}\p{N}])`,
  "gi",
);
const HASHTAGS = /^(?:#[\p{L}\p{N}_]+[\s,.]*)+$/u;
/** Lines that are a contact, not product data: a phone number or only hashtags. */
const isContactLine = (line: string) => re(PHONE.source).test(line) || HASHTAGS.test(line.trim());

const decimal = (whole: string, frac: string | undefined) =>
  whole.replace(/[  ]/g, "") + (frac ? `.${frac}` : "");

function price(text: string): string | null {
  for (const source of [PRICE_AFTER, PRICE_BEFORE, PRICE_LABEL]) {
    for (const m of text.matchAll(re(source, "g"))) {
      // Money has at most 2 decimals; "1.250" is not a price we can read safely.
      if (m[2] && m[2].length > 2) continue;
      const v = decimal(m[1], m[2]);
      if (Number(v) > 0 && v.replace(".", "").length <= 10) return v;
    }
  }
  return null;
}

/** A labelled weight ("Çəki: 3,2") first; a bare "3,2 q" only up to 1000 g (a year is not grams). */
function weight(text: string): string | null {
  for (const m of text.matchAll(re(WEIGHT_LABEL, "g"))) {
    const v = decimal(m[1], m[2]);
    if (Number(v) > 0 && Number(v) <= 10_000) return v;
  }
  for (const m of text.matchAll(re(WEIGHT_UNIT, "g"))) {
    const v = decimal(m[1], m[2]);
    if (Number(v) > 0 && Number(v) <= 1000) return v;
  }
  return null;
}

const METAL_WORDS: [MetalType, RegExp][] = [
  // Not "qızılı" (golden), "qızılgül" (rose), "golden", "золотистый".
  ["GOLD", /qizil(?!i(?!\p{L})|\s?gul)|\bgold(?!en)|(?<!по)золот(?!ист)/gu],
  ["SILVER", /gumus(?!u(?!\p{L}))|silver|(?<!по)серебр(?!ист)/gu],
  ["PLATINUM", /platin|платин/gu],
  ["PALLADIUM", /palladi|паллади/gu],
];
/** "gold plated", "qızıl suyuna", "qızıl örtüklü", "polad rəngli", "gold-filled": a coating or a colour. */
const COATING_AFTER =
  /^\p{L}*[\s-]*(?:plated|plating|filled|tone|vermeil|suy|ortu|reng|colou?r|цвет|покрыт|напылен)/u;
/** "polad deyil", "nikelsiz", "not gold", "не золото": the text says it is not this metal. */
const NOT_AFTER = /^\p{L}*\s+(?:deyil|yoxdur|yoxdu)|^s[iu]z(?!\p{L})/u;
const NOT_BEFORE = /(?:^|[^\p{L}])(?:not|no|non|without|не|без|нет)[\s-]+$/u;

/** Where the text names one of these as what the piece is made of; coatings, colours and denials do not count. */
function mentions<T>(text: string, words: [T, RegExp][]): T[] {
  const found: { what: T; at: number }[] = [];
  for (const [what, pattern] of words)
    for (const m of text.matchAll(pattern)) {
      const at = m.index ?? 0;
      const after = text.slice(at + m[0].length, at + m[0].length + 30);
      if (COATING_AFTER.test(after) || NOT_AFTER.test(after)) continue;
      if (NOT_BEFORE.test(text.slice(Math.max(0, at - 12), at))) continue;
      found.push({ what, at });
    }
  return found.sort((a, b) => a.at - b.at).map((f) => f.what);
}

/** Bijouterie metals (backend `FashionMaterial`), as whole words where they are short. */
const MATERIAL_WORDS: [MetalMaterial, RegExp][] = [
  ["STAINLESS_STEEL", /(?<!\p{L})polad|stainless|\bsteel\b|(?<!\p{L})стал(?:ь|и|ьн)|нержав/gu],
  ["TITANIUM", /(?<!\p{L})titan|титан/gu],
  ["TUNGSTEN", /volfram|tungsten|вольфрам/gu],
  ["ALUMINIUM", /al[iu]mini|aluminum|алюмини/gu],
  ["COPPER", /(?<!\p{L})mis(?:den|dir)?(?!\p{L})|\bcopper|(?<!\p{L})мед(?:ь|и|н\p{L}*)(?!\p{L})/gu],
  ["BRASS", /(?<!\p{L})latun|\bbrass\b|латун/gu],
  ["METAL_ALLOY", /(?<!\p{L})erinti|\balloy|(?<!\p{L})сплав/gu],
];
const PLATED_WORDS: [MetalMaterial, RegExp][] = [
  [
    "GOLD_PLATED",
    /qizil\s*(?:suy|ortu)|gold[\s-]*(?:plat|filled)|vermeil|позоло[тч]|золот\p{L}*\s+(?:покрыт|напылен)/gu,
  ],
  [
    "SILVER_PLATED",
    /gumus\s*(?:suy|ortu)|silver[\s-]*plat|посеребр|серебр\p{L}*\s+(?:покрыт|напылен)/gu,
  ],
];
/** Other materials: next to one of these a metal may be only the clasp, so none is chosen. */
const OTHER_MATERIAL =
  /(?<!\p{L})(?:deri|muncuq|taxta|agac|suse|keramik|qatran|parca|leather|bead|wood|glass|ceramic|resin|textile)|tebii das|natural stone|(?<!\p{L})(?:кож[аеу]|бисер|бусин|дерев|стекл|керами|смол|ткан)|натуральн\p{L}* кам/u;

/** Base metals the text names, each once. */
const baseMetals = (text: string) => [...new Set(mentions(text, MATERIAL_WORDS))];

/**
 * The one metal of a bijouterie piece. Two metals ("polad, qızıl suyuna"), another material or a
 * precious metal next to it leave the choice to the seller.
 */
function material(text: string): MetalMaterial | null {
  const plated = PLATED_WORDS.filter(([, pattern]) => text.search(pattern) >= 0).map(([m]) => m);
  const found = [...new Set([...baseMetals(text), ...plated])];
  if (found.length !== 1 || OTHER_MATERIAL.test(text)) return null;
  return mentions(text, METAL_WORDS).length === 0 ? found[0] : null;
}

/** Gold karats as finenesses: 9K = 375, 14K = 585, 18K = 750, 22K = 916, 24K = 999. */
const KARAT: Record<string, number> = { "9": 375, "14": 585, "18": 750, "22": 916, "24": 999 };
const KARAT_RE = /(?<![\d.,])(9|14|18|22|24)\s?(?:k|kt|karat|карат)(?![\p{L}\p{N}])/u;
/** A bare "585" counts only on a line that names a metal or the word for fineness. */
const FINENESS_WORD =
  /eyar|ayar|proba|проб|fineness|hallmark|damga|qizil|gold|золот|gumus|silver|серебр|platin|платин|palladi|паллади/u;

/** Three-digit finenesses that stand alone, next to a metal or fineness word. */
function finenessNumbers(text: string): number[] {
  // Prices, weights (also labelled ones without a unit) are blanked out first.
  let rest = text;
  for (const source of [PRICE_AFTER, PRICE_BEFORE, PRICE_LABEL, WEIGHT_LABEL, WEIGHT_UNIT])
    rest = rest.replace(re(source, "g"), (s) => " ".repeat(s.length));
  const found: number[] = [];
  for (const line of rest.split("\n")) {
    if (!FINENESS_WORD.test(line)) continue;
    for (const m of line.matchAll(/(?<![\d.,])(\d{3})(?![\d]|[.,]\d)/gu)) {
      if (UNIT_AFTER.test(line.slice((m.index ?? 0) + m[0].length))) continue;
      found.push(Number(m[1]));
    }
  }
  return found;
}

function metalAndFineness(
  text: string,
  finenesses: AutofillFineness[],
): { metal: MetalType | null; fineness: string | null } {
  const words = [...new Set(mentions(text, METAL_WORDS))];
  const named = words[0] ?? null;
  const karat = KARAT_RE.exec(text);
  const candidates: { value: number; gold?: boolean }[] = [
    ...(karat ? [{ value: KARAT[karat[1]], gold: true }] : []),
    ...finenessNumbers(text).map((value) => ({ value })),
  ];
  let conflict = false;
  for (const c of candidates) {
    const options = finenesses.filter(
      (f) => f.fineness === c.value && (!c.gold || f.metal === "GOLD"),
    );
    const mine = named ? options.filter((f) => f.metal === named) : options;
    // Without a metal word the number must belong to one metal only (999 is gold or silver).
    if (mine.length === 1) return { metal: mine[0].metal, fineness: mine[0].value };
    // "Qızıl sırğa 925": the word and the number disagree, so neither is trusted.
    if (named && mine.length === 0 && options.length > 0) conflict = true;
  }
  // Without a fineness, "polad üzük, qızıl detallı" or "qızıl və gümüş" does not say which one it is.
  const unclear = conflict || words.length > 1 || baseMetals(text).length > 0;
  return { metal: unclear ? null : named, fineness: null };
}

/** Who it is for: anywhere in the text ("Uşaqlar üçün"), but not "uşaqlardan uzaq saxlayın". */
const KIDS = /(?<!\p{L})usaq(?!\p{L}*dan)|\bkids?\b|(?<!from )\bchild|детск/u;
const MEN = /(?<!\p{L})kisi|\bmen'?s\b|мужск/u;
const WOMEN = /(?<!\p{L})qadin|\bwom[ae]n|женск/u;
/** "dəsti", "set"; not "dəstək" (support) or "set with diamonds". */
const SET =
  /(?<!\p{L})dest(?:i|ini|in|de|den|ler\p{L}*)?(?!\p{L})|\bset\b(?! (?:with|in)\b)|комплект|гарнитур/u;
const RING = /(?<!\p{L})uzu[ky]|\brings?\b|кольц/u;

/** Pieces by category. An engagement or wedding word counts only next to a ring. */
const PIECES: [string, RegExp][] = [
  [
    "nisan-uzukleri",
    /(?<!\p{L})nisan\s+uzu[ky]|engagement\s+(?:ring|band)|помолвочн\p{L}*\s+кольц/u,
  ],
  [
    "toy-uzukleri",
    /(?<!\p{L})toy\s+uzu[ky]|(?<!\p{L})alyans|wedding\s+(?:ring|band)|обручальн\p{L}*\s+кольц/u,
  ],
  ["broslar", /(?<!\p{L})bros|brooch|брош/u],
  ["asqilar", /(?<!\p{L})asqi|pendant|кулон|подвес/u],
  ["zencirler", /zencir|\bchain|цепь|цепоч/u],
  ["sirgalar", /sirga|earring|серьг/u],
  ["ayaq-qolbaqlari", /ayaq\s+(?:qolba|bilerz)|xalxal|anklet|браслет\p{L}*\s+на\s+ногу/u],
  ["qolbaqlar", /qolba[qg]|bilerzi[ky]|bracelet|браслет/u],
  ["zaponkalar", /zaponka|cuff\s?link|запонк/u],
];
const KNOWN = new Set(["usaq-zergerliyi", "kisi-zergerliyi", "destler", ...PIECES.map(([s]) => s)]);

/** The pieces a text names; a ring of no said kind is "ring", which is no category by itself. */
function pieces(text: string): string[] {
  const found = new Set(PIECES.filter(([, pattern]) => pattern.test(text)).map(([slug]) => slug));
  if (RING.test(text) && !found.has("nisan-uzukleri") && !found.has("toy-uzukleri"))
    found.add("ring");
  // "Zəncirli asqı" is a pendant, "ayaq qolbağı" is not a bracelet.
  if (found.has("asqilar")) found.delete("zencirler");
  if (found.has("ayaq-qolbaqlari")) found.delete("qolbaqlar");
  return [...found];
}

/**
 * The category: cufflinks and who the piece is for first, then a set, then the piece. The name decides before the
 * rest of the text; two different pieces, a plain "üzük" and a plain "boyunbağı" choose nothing.
 */
function category(text: string, title: string, categories: AutofillCategory[]): string | null {
  const offered = (slug: string) => (categories.some((c) => c.value === slug) ? slug : null);
  const inTitle = pieces(title);
  if (KIDS.test(text)) return offered("usaq-zergerliyi");
  if (inTitle.length === 1 && inTitle[0] === "zaponkalar") return offered("zaponkalar");
  if (MEN.test(text) && !WOMEN.test(text)) return offered("kisi-zergerliyi");
  for (const [part, found] of [
    [title, inTitle],
    [text, pieces(text)],
  ] as const) {
    if (SET.test(part)) return offered("destler");
    if (found.length > 0) return found.length === 1 ? offered(found[0]) : null;
  }
  // A category an admin added later: its own name in the text.
  for (const c of categories) {
    const label = fold(c.label).trim();
    if (!KNOWN.has(c.value) && label.length >= 4 && text.includes(label)) return c.value;
  }
  return null;
}

const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

const DATA_PATTERNS = [PRICE_AFTER, PRICE_BEFORE, PRICE_LABEL, WEIGHT_UNIT, WEIGHT_LABEL].map(
  (source) => re(source),
);

/** A line with a price or weight (labelled or not), a contact, or no words is not a name or a sentence. */
function isDataLine(line: string): boolean {
  const folded = fold(line);
  return (
    DATA_PATTERNS.some((p) => p.test(folded)) || isContactLine(line) || !/\p{L}{2}/u.test(folded)
  );
}

/** Words a one-line head may not start with: labels, not names. */
const NOT_A_NAME =
  /^(?:ceki|weight|вес|масса|qiymet|price|цена|стоимость|model|модель|proba|проба|eyar|ayar|fineness)(?![\p{L}])/u;

const fitsName = (l: string) => l.length >= NAME_MIN && l.length <= NAME_MAX;

/**
 * The first line that reads like a name: letters, 3 to 120 characters, no price, weight or contact.
 * One-line text ("Leyla — qızıl üzük, 585, 3,2 q, 450 AZN") gives the part before the first comma
 * or digit.
 */
function name(all: string[]): string | null {
  const line = all.find((l) => fitsName(l) && !isDataLine(l));
  if (line) return line;
  const first = all.find((l) => !isContactLine(l));
  const head = first
    ?.split(/[,;\d]/u)[0]
    .replace(/[\s\-–—:.]+$/u, "")
    .replace(/\s+(?:proba|проба|əyar|eyar|ayar)$/iu, "")
    .trim();
  // One word ("Gold", "Model") or a label ("Çəki: ...") is not a product name.
  if (!head || !/\s/u.test(head) || NOT_A_NAME.test(fold(head))) return null;
  return fitsName(head) && /\p{L}{2}/u.test(head) && !isDataLine(head) ? head : null;
}

/** The rest of the text as sentences: lines other than the name, data and contact lines. */
function description(all: string[], title: string | null): string | null {
  const rest = all.filter((l) => l !== title && !isDataLine(l));
  const text = rest.join(" ").trim();
  if (text.length < 10) return null;
  if (text.length <= DESCRIPTION_MAX) return text;
  const cut = text.slice(0, DESCRIPTION_MAX);
  const end = cut.lastIndexOf(". ");
  return end > DESCRIPTION_MAX / 2 ? cut.slice(0, end + 1) : cut.trimEnd();
}

export function readProductText(
  text: string,
  options: { categories: AutofillCategory[]; finenesses: AutofillFineness[] },
): Autofill {
  const all = lines(text ?? "");
  const title = name(all);
  // Phone numbers and years are removed before any number is read.
  // Hashtag-only lines ("#qizil #uzuk") are tags, not a description of this piece: they never
  // decide the metal or the category.
  const folded = fold(
    all
      .filter((l) => !HASHTAGS.test(l.trim()))
      .map((l) => l.replace(PHONE, " ").replace(YEAR, " "))
      .join("\n"),
  );
  const { metal, fineness } = metalAndFineness(folded, options.finenesses);
  return {
    name: title,
    category: category(folded, fold(title ?? ""), options.categories),
    metal,
    material: metal ? null : material(folded),
    fineness,
    weight: weight(folded),
    price: price(folded),
    description: description(all, title),
  };
}

/** The fields a reading filled, in form order, for the "filled from the file" note. */
export function filledFields(a: Autofill): AutofillField[] {
  const order: [AutofillField, unknown][] = [
    ["name", a.name],
    ["category", a.category],
    ["metal", a.metal],
    ["material", a.material],
    ["fineness", a.fineness],
    ["weight", a.weight],
    ["price", a.price],
    ["description", a.description],
  ];
  return order.filter(([, v]) => v !== null).map(([k]) => k);
}
