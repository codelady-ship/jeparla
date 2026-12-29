import type { FashionMaterial, MetalType } from "@/types/api";
import { MATERIAL_GROUPS } from "@/types/merchant";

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
  material: FashionMaterial | null;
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
// Not the currency of a number before it: "585 AZN 750 q".
const PRICE_BEFORE = String.raw`(?<!\d\s*)${CURRENCY}\s*${NUM}`;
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

/** The one value of a list; two different ones do not say which is this piece's. */
const only = (values: string[]): string | null => {
  const [first] = values;
  return first !== undefined && values.every((v) => Number(v) === Number(first)) ? first : null;
};

// The rules for prices and weights below are the backend's `DraftSuggestions` (#598): keep both alike.
/** The words of the same part of the line before a number: after the last comma, sentence or price. */
const before = (text: string, at: number) =>
  text
    .slice(Math.max(0, at - 60), at)
    .split(/[,;|/]\s|\.\s|\n|₼|(?<!\p{L})(?:azn|manat|манат)/u)
    .at(-1)!;
/** The words after a number, on its own line. */
const after = (text: string, end: number) => text.slice(end, end + 30).split("\n")[0];
/** "3-4 q", "300 - 500 AZN": the second number of a range. */
const RANGE_BEFORE = /\d\s*[-–—]\s*$/u;
const CURRENCY_FIRST = re(String.raw`^\s*${CURRENCY}`);
const OTHER_CURRENCY = /^\s*(?:usd|dollar|\$|eur|€|руб|р\.|₽|rub|tl|₺|try|доллар|евро)/u;
const NEW_PRICE =
  /yeni\s+qiymet|yeni\s*:?\s*$|endiriml[ie]|new price|(?<!\p{L})now(?!\p{L})|нов\p{L}*\s+цен|со скидкой|endirim(?:den)?\s+(?:sonra|qiymet(?!d[ea]n))|after discount|sale price|после скидк/u;
/** "500 AZN, 350 AZN endirimdən sonra"; not "500 AZN endirimdən sonra 350 AZN". */
const NEW_PRICE_AFTER =
  /^\s*\(?\s*(?:endirimden\s+sonra|endirim\s+qiymeti|after discount|после скидки)(?!\s*[:\-–—]?\s*\d)/u;
/** An old price, a discount or a delivery fee. */
const NOT_THE_PRICE = String.raw`kohne|evvelki|old price|(?<!\p{L})was(?!\p{L})|стар\p{L}*\s+цен|раньше|endirim|discount|скидк|(?:catdirilma|delivery|shipping|доставк)(?!\p{L}*\s+(?:pulsuz|odenissiz|daxil|ile(?!\p{L})|var(?!\p{L}|\s*:)|free|included|бесплатн|включен))`;
/** A part of the price: "ayda 45 AZN", "hər ay 45 AZN", "ilkin ödəniş 100 AZN", "beh 50 AZN". */
const INSTALMENT = String.raw`(?<!\p{L})(?:ayda|ayliq|ayina|her\s+ay(?!\p{L})|ilkin|avans|beh(?!\p{L}{3})|per month|monthly|deposit|в месяц|ежемесячн|первонач|задаток|аванс)`;
/** "hissə-hissə 45 AZN", "kredit 45 AZN", "12 ay 45 AZN", but not "zəmanət 12 ay" or "kredit var"; after the amount it says only how one may pay. */
const IN_PARTS = String.raw`(?<!\p{L})(?:hisse[\s-]+hisse|taksit|kredit(?!siz|\s+(?:var(?!i)|yox))|кредит|рассрочк|instal?lment)|(?<!(?:zemanet|qaranti|гаранти)\p{L}{0,4}\s{0,3}[:\-–—]?\s{0,3}\d?)\d\s*ay\s*[:=x*\-–—]?\s*$`;
/** "45 AZN/ay", "45 AZN/month"; not "450 AZN / Ay formalı". */
const PER_MONTH_AFTER = /^\s*\/\s*(?:ay|month|mo|мес\p{L}*)(?!\p{L}|\s+(?:formal|sekil))/u;
const REGION = String.raw`(?<!\p{L})(?:rayon|bolge|region|район|регион)`;
const NOT_THE_PRICE_BEFORE = re(
  String.raw`${NOT_THE_PRICE}|${INSTALMENT}|${IN_PARTS}|${REGION}(?!u(?!\p{L}))`,
);
/** "10 AZN rayonlar" is a fee; "480 AZN rayonlara göndərilir" is the price. */
const NOT_THE_PRICE_AFTER = re(
  String.raw`^\s*\(?\s*(?:${REGION}\p{L}*\s*(?:$|[,;.)])|(?:${REGION}\p{L}*\s+)?(?:${NOT_THE_PRICE}|${INSTALMENT}))`,
);
/** "Çatdırılma pulsuz 100 AZN-dən": from which amount the delivery is free. */
const DELIVERY = /catdirilma|delivery|shipping|доставк/u;
const FROM_AMOUNT = /^\s*-?\s*d[ea]n(?!\p{L})|^\s*ve\s+(?:yuxari|artiq|cox)/u;
const FROM_BEFORE = /(?<!\p{L})(?:от|свыше|from|over|above)\s*$/u;
/** "Çatdırılma: Bakı 5 AZN, rayonlar 10 AZN": the later amounts of a delivery list. */
const DELIVERY_LIST = re(
  String.raw`(?:catdirilma|delivery|shipping|доставк)[^\n]*\d\s*${CURRENCY}(?![^\n]*(?:qiymet|price|цен|стоимост))`,
);
const lineBefore = (text: string, at: number) =>
  text.slice(Math.max(text.lastIndexOf("\n", at - 1) + 1, at - 120), at);
/** "1 qram 150 AZN", "150 AZN/q": the price of a gram, not of the piece. */
const PER_GRAM_BEFORE =
  /(?:(?:(?<![\d.,])1\s*|(?<!\p{L})bir\s+)(?:qram\p{L}*|gram\p{L}*|qr|gr|q|g|грам\p{L}*|гр|г)|(?<!\p{L})(?:qrami|per gram|за грамм))\s*[:=\-–—]?\s*$/u;
const PER_GRAM_AFTER = /^\s*(?:\/|per\s|за\s|bir\s)\s*(?:1\s*)?(?:qr|gr|q|g|г)/u;
/** "ölçü 17 450 AZN": a size or a model number run into the price. */
const NUMBERED_BEFORE = /(?:olcu\p{L}*|size|размер\p{L}*|№|model|модель|kod|код)\s*[.:#№]?\s*$/u;

function price(text: string): string | null {
  const marked: string[] = [];
  const plain: string[] = [];
  for (const sources of [[PRICE_AFTER, PRICE_BEFORE], [PRICE_LABEL]]) {
    for (const m of sources.flatMap((source) => [...text.matchAll(re(source, "g"))])) {
      const at = m.index ?? 0;
      const words = before(text, at);
      // After a labelled number its currency: "qiymət: 45 azn/ay" is read like "45 azn/ay" (#643).
      const next = after(text, at + m[0].length).replace(CURRENCY_FIRST, "");
      // Money has at most 2 decimals; "1.250" is not a price we can read safely.
      if ((m[2] && m[2].length > 2) || OTHER_CURRENCY.test(next)) continue;
      if (RANGE_BEFORE.test(words) || /^\s*[-–—]\s*\d/u.test(next)) return null;
      if (/\D/u.test(m[1]) && NUMBERED_BEFORE.test(words)) return null;
      const v = decimal(m[1], m[2]);
      if (!(Number(v) > 0) || v.replace(".", "").length > 10) continue;
      if (PER_GRAM_BEFORE.test(words) || PER_GRAM_AFTER.test(next) || PER_MONTH_AFTER.test(next))
        continue;
      const line = lineBefore(text, at);
      if (
        (FROM_AMOUNT.test(next) && DELIVERY.test(line + next)) ||
        (FROM_BEFORE.test(words) && DELIVERY.test(line))
      )
        continue;
      if (NEW_PRICE.test(words) || NEW_PRICE_AFTER.test(next)) marked.push(v);
      else if (DELIVERY_LIST.test(lineBefore(text, at))) continue;
      else if (!NOT_THE_PRICE_BEFORE.test(words) && !NOT_THE_PRICE_AFTER.test(next)) plain.push(v);
    }
    // A labelled number without a currency counts only when no price has one.
    if (marked.length > 0) return only(marked);
    if (plain.length > 0) return only(plain);
  }
  return null;
}

/** Stones and pearls by their first letters. */
const STONE = String.raw`(?<!\p{L})(?:brilyant|das|qas|almaz|zirkon|sirkon|mirvari|zumrud|yaqut|rubin|sapfir|safir|ametist|topaz|opal|granat|firuze|eqiq|oniks|moissanit|stones?|diamonds?|pearls?|emerald|ruby|rubies|sapphire|amethyst|garnet|turquoise|камн|камен|бриллиант|алмаз|жемчуг|изумруд|рубин|сапфир|аметист|топаз|опал|гранат|бирюз|циркон|фианит|муассанит)\p{L}*`;
/** "Brilyant (0,25 q)", "вес камня 0,3 г", "daşın ümumi çəkisi 0,3 q": the stone's weight, not the piece's. */
const STONE_BEFORE = re(
  String.raw`${STONE}\s*(?:umumi\s*|total\s*|общ\p{L}*\s*)?(?:ceki\p{L}*|weight|вес)?\s*[(:\-–—]*\s*$`,
);
/** "Daşlar: 5 ədəd, 0,3 q": a line about the stones. */
const STONE_LINE = re(
  String.raw`^\s*(?:${STONE}\s*:|(?:das(?:lar)?|stones?|камни|камень)\s*[-–—]\s)`,
);
/** "Daş: sapfir, çəki: 3,2 q", "Камень: сапфир, вес изделия 3,2 г": the piece's own weight on such a line; under a gram it is the stone's. */
const PIECE_WEIGHT =
  /(?:вес|масса)\s+изделия\s*[:\-–—]?\s*$|(?:mehsulun|memulatin|uzuyun|sirganin|zencirin|qolbagin|asqinin|boyunbaginin)\s+(?:umumi\s+)?cekisi\s*[:\-–—]?\s*$/u;
/** A lone "0,3 q" with only "brilyant" on the next line. */
const STONE_BELOW = re(String.raw`^[^\S\n]*\n\s*${STONE}\s*(?:\n|$)`);
/** "0,3 q brilyant"; not "3,2 q brilyant qaşlı", "3,2 q daşlı": there the piece is weighed. */
const STONE_AFTER = re(
  String.raw`^\s*\(?\s*(?!\p{L}*l[iu](?!\p{L})|\p{L}+\s+(?:qas|das)\p{L}*l[iu](?!\p{L}))${STONE}`,
);
/** "1 qram 150 AZN": the unit of a price. */
const PRICE_FOLLOWS = re(String.raw`^\s*[:=\-–—]?\s*${NUM}\s*${CURRENCY}`);
const NOT_GRAMS = /^\s*(?:mq|mg|мг|ct|karat|кар)/u;

/** A labelled weight ("Çəki: 3,2") first; a bare "3,2 q" only up to 1000 g (a year is not grams). */
function weight(text: string): string | null {
  for (const [source, max] of [
    [WEIGHT_LABEL, 10_000],
    [WEIGHT_UNIT, 1000],
  ] as const) {
    const found: string[] = [];
    for (const m of text.matchAll(re(source, "g"))) {
      const at = m.index ?? 0;
      const words = before(text, at);
      const next = after(text, at + m[0].length);
      const line = lineBefore(text, at);
      const ownWeight =
        PIECE_WEIGHT.test(words) ||
        (source === WEIGHT_LABEL && m[1] !== "0" && /[,;]\s*$/u.test(line));
      if (
        (STONE_LINE.test(line) && !ownWeight) ||
        (source === WEIGHT_UNIT &&
          m[1] === "0" &&
          !line.trim() &&
          STONE_BELOW.test(text.slice(at + m[0].length))) ||
        STONE_BEFORE.test(words) ||
        STONE_AFTER.test(next) ||
        NOT_GRAMS.test(next)
      )
        continue;
      if (RANGE_BEFORE.test(words) || /^\s*[-–—]\s*\d/u.test(next)) return null;
      const v = decimal(m[1], m[2]);
      if (v === "1" && source === WEIGHT_UNIT && PRICE_FOLLOWS.test(next)) continue;
      if (Number(v) > 0 && Number(v) <= max) found.push(v);
    }
    if (found.length > 0) return only(found);
  }
  return null;
}

const METAL_WORDS: [MetalType, RegExp][] = [
  // Not "qızılı" (golden), "qızılgül" (rose), "golden", "золотистый".
  ["GOLD", /qizil(?!i(?!\p{L})|\s?gul)|\bgold(?!en)|(?<!по)золот(?!ист)/gu],
  ["SILVER", /gumus(?!u(?!\p{L}))|silver|(?<!по)серебр(?!ист)/gu],
  ["PLATINUM", /platin(?!g)|платин/gu],
  ["PALLADIUM", /palladi|паллади/gu],
];
/** Parts of a text that say one thing each: lines, sentences, "a, b" (never "3,2"). */
const CLAUSE = /[,;](?!\d)|\.(?=\s|$)|\n/u;
/** "gold plated", "qızıl suyuna", "qızıl örtüklü", "polad rəngli", "gold-filled": a coating or a colour. */
const COATING_AFTER =
  /^\p{L}*[\s-]*(?:plated|plating|electroplat|filled|layer|coat|dipp|over(?!\p{L})|pvd|tone|vermeil|suy|ortu|ile\s+ortul|cekil|salin|kaplama|vari|kimi|reng|colou?r|цвет|покрыт|напылен)/u;
/** "nikelsiz"; "polad qutuda", "polad iynə": the box or a small part, not the piece. */
const NOT_AFTER =
  /^s[iu]z(?!\p{L})|^\p{L}*\s+(?:qutu|iyne|qifil|qarmaq|box|clasp|pins?(?!\p{L})|posts?(?!\p{L})|hook|короб|зам[ок]|застеж|швенз)/u;
const NOT_BEFORE =
  /(?:^|[^\p{L}])(?:(?:no|non|nickel|german|tibetan)[\s-]+|(?:под|цвета?|покрыт\p{L}*|напылен\p{L}*|(?:plated|coated|dipped|covered) (?:with|in)|pvd|over|(?<!gold\s|silver\s)plating)[\s-]+(?:\d+\s?\p{L}*\s+)?)$/u;
/** A part of the text that denies something ("qızıl və ya gümüş deyil") names no metal, set or wearer. */
const DENIED = /(?<!\p{L})(?:deyil\p{L}*|yoxdur?|olmayan|not|without|не|без|нет)(?!\p{L})/u;
/** An imitation: no metal the text names can be trusted. */
const IMITATION =
  /imitation|imitasiya|(?<!\p{L})(?:fake|faux|saxta)(?!\p{L})|yalanci|имитац|искусственн\p{L}* (?:золот|серебр)/u;
const COSTUME = /bijuter|бижутер|costume jewel|fashion jewel/u;
/** Shop names, web addresses and "@" names may hold a metal word ("Gold Baku mağazası"). */
const SHOP_LINE = /magazasi|zergerlik evi|(?<!\p{L})(?:shop|store|магазин|салон)(?!\p{L})/u;
const ADDRESS = /(?:https?:\/\/|www\.)\S+|@[\w.]+|\b[\w-]+\.(?:az|com|net|ru)\b/gu;

const COATING_LABEL = String.raw`^\s*(?:ortuk|ortuyu|uz ortuyu|kaplama|(?:gold |silver )?(?:plating|coating)|finish|покрытие|напыление|(?:вид|тип|цвет|материал)\s+(?:покрытия|напыления))(?:\s+(?:novu|rengi|metali|materiali|qalinligi|type|material|metal|thickness|colou?r))?\s*`;
/** "18K qızıl", "золото": a value that starts with gold or silver. */
const METAL_START = String.raw`(?:\d{1,3}\s?(?:k|kt|karat|карат)?\s+)?(?:(?:ag|sari|white|yellow|rose)\s+)?(?:qizil|gold|gumus|silver|золот|серебр)`;
/** "Örtük: 18K qızıl", "Örtük 18K qızıl", "Plating: rhodium": a line about the coating only. */
const COATING_LINE = re(String.raw`${COATING_LABEL}(?:[:\-–—]|(?<!finish\s*)(?=${METAL_START}))`);

/** A line that ends in the middle of "18K qızıl / suyuna salınmış": the metal, then its coating or colour. */
const METAL_END =
  /(?:(?:qizil|gumus)\p{L}{0,3}|gold|silver|золот\p{L}*|серебр\p{L}*|(?<![\d.,])\d{1,2}\s?(?:k|kt|karat|карат))\s*-?$/u;
/** Words that also start a sentence of their own ("Layered look", "Rəngli sirkonlar") need an end or a piece after them. */
const PHRASE_END = String.raw`(?=\s*(?:$|[,.;)])|\s+(?:metal|beads?|muncuq|uzu[ky]|sirga|zencir|qolbaq|asqi|boyunbag|ring|necklace|chain|bracelet|earring|pendant|кольц|серьг|цеп|браслет|(?:\d{3}\s+)?(?:gumus|silver|sterling|polad|steel|stainless|latun|brass|copper)))`;
const COATING_START = re(
  String.raw`^(?:suyu(?:na)?(?!\p{L})|suyun[ad]a?dir|suya\s+(?:cekil|salin)|ortuklu(?:dur)?(?!\p{L}|\s+qutu)|ile\s+ortul|cekil(?!is|\p{L}*\s+is(?!\p{L}))|salin(?:mis|ib)|over\s+(?:sterling|925|silver|brass|steel|stainless|copper)|(?:electro)?plated(?!\p{L}|\s+(?:with|in)(?!\p{L}))|(?:ortulu|kaplama|plating|coating|layered|filled|coated|dipped|tone|colou?red|rengli|rengde|kaplama(?:li|dir)|rengin\p{L}*)${PHRASE_END})`,
);
/** "золотом / покрытое"; not "Золото 585 / Покрыто родием". */
const COVERED_WITH = /(?:золот|серебр)(?:ом|ое|ым|яное|яным)$/u;
const COVERED_START = /^(?:покрыт|напылен)\p{L}*(?!\p{L}|\s+роди)/u;
/** "plated with / 18K gold", "покрытие / золото 585"; not "родиевое покрытие / Золото 585". */
const COATING_END =
  /(?<!\p{L})(?:(?:plated|coated|dipped|covered)\s+(?:with|in)|покрыт[оаы]|под|pvd|over)$|(?<=\p{L}[\s,]+)(?<!(?:ого|его|ый|ий)\s)цвета?$|(?:[,;]\s*|\sс\s+)(?:покрыт|напылен)\p{L}*$/u;
/** "Örtük: / 18K qızıl": the label of a coating without its value. */
const COATING_LABEL_ALONE = re(String.raw`${COATING_LABEL}[:\-–—]?$`);
const STARTS_WITH_METAL = re(String.raw`^${METAL_START}`);
/** "Əyar: / 585". */
const FINENESS_LABEL = /^(?:eyar|ayar|proba|проба|fineness|hallmark)\s*[:\-–—]?$/u;
/** A label at the start ("Kaplama: 18K qızıl"): the line speaks for itself. */
const LABELLED = /^[\p{L} ]{2,30}:/u;
/** A line that is only a label: two in a row are the head of a table, whose values come in another order. */
const BARE_LABEL =
  /^(?:metal\p{L}*|material\p{L}*|ceki\p{L}*|weight|qiymet\p{L}*|price|eyar\p{L}*|ayar\p{L}*|proba|fineness|hallmark|finish|ortuk|ortuyu|kaplama|plating|coating|olcu\p{L}*|size|reng\p{L}*|colou?r|das\p{L}*|stones?|kod|code|model|ad|name|вес|масса|цена|проба|металл|материал|размер|цвет|покрытие|камн\p{L}*|камень|вставка)\s*[:\-–—]?$/u;

/** The lines of a text, with a phrase that a line break cut in two put together again (#615, #617). */
function wholeLines(text: string): string[] {
  const out: string[] = [];
  let above = "";
  const all = text.split("\n");
  for (const [i, line] of all.entries()) {
    const last = out.at(-1);
    const goesOn =
      last !== undefined &&
      !LABELLED.test(line) &&
      ((METAL_END.test(last) && COATING_START.test(line)) ||
        (COVERED_WITH.test(last) && COVERED_START.test(line)) ||
        (COATING_END.test(last) && STARTS_WITH_METAL.test(line)) ||
        (!BARE_LABEL.test(above) &&
          ((COATING_LABEL_ALONE.test(last) && STARTS_WITH_METAL.test(line)) ||
            (FINENESS_LABEL.test(last) &&
              /^\d{1,3}(?![\d.,])/u.test(line) &&
              // Two numbers under a label: which one is its value is not said.
              !/^\d{3}(?!\d)/u.test(all[i + 1] ?? "")))));
    if (goesOn) out[out.length - 1] = `${last} ${line}`;
    else {
      above = last ?? "";
      out.push(line);
    }
  }
  return out;
}

/**
 * Said the way the rules below know: "qızıl örtüklü"; rhodium and other coatings say nothing, nor does a finish of
 * the piece's own metal ("Metal: gold / Finish: matte gold").
 */
const coatingLine = (line: string, own: MetalType[]) =>
  [
    /qizil|gold|золот/u.test(line) && !own.includes("GOLD") && "qizil ortuklu",
    /gumus|silver|серебр/u.test(line) && !own.includes("SILVER") && "gumus ortuklu",
  ]
    .filter(Boolean)
    .join(" ; ");

/** The text without the lines and parts that say nothing sure about what the piece is. */
function stated(text: string): string {
  const sure = (line: string) =>
    line
      .replace(ADDRESS, " ")
      .split(CLAUSE)
      .filter((part) => !DENIED.test(part))
      .join(" ; ");
  const all = wholeLines(text).filter((line) => !SHOP_LINE.test(line));
  // The ";" keeps words and numbers of different lines apart: "Metal: gümüş / Örtük: rodium".
  const own = mentions(
    all
      .filter((line) => !COATING_LINE.test(line))
      .map(sure)
      .join(" ;\n"),
    METAL_WORDS,
  );
  return all
    .map((line) => sure(COATING_LINE.test(line) ? coatingLine(line, own) : line))
    .join(" ;\n");
}

/** Where the text names one of these as what the piece is made of; coatings, colours and parts do not count. */
function mentions<T>(text: string, words: [T, RegExp][]): T[] {
  const found: { what: T; at: number }[] = [];
  for (const [what, pattern] of words)
    for (const m of text.matchAll(pattern)) {
      const at = m.index ?? 0;
      const after = text.slice(at + m[0].length, at + m[0].length + 30);
      if (COATING_AFTER.test(after) || NOT_AFTER.test(after)) continue;
      if (NOT_BEFORE.test(text.slice(Math.max(0, at - 24), at))) continue;
      found.push({ what, at });
    }
  return found.sort((a, b) => a.at - b.at).map((f) => f.what);
}

/** Bijouterie metals (backend `FashionMaterial`), as whole words where they are short. */
const MATERIAL_WORDS: [FashionMaterial, RegExp][] = [
  ["STAINLESS_STEEL", /(?<!\p{L})polad|stainless|\bsteel\b|(?<!\p{L})сталь|из стали|нержав/gu],
  ["TITANIUM", /(?<!\p{L})titan(?!ik)|титан(?!ик)/gu],
  ["TUNGSTEN", /volfram|tungsten|вольфрам/gu],
  ["ALUMINIUM", /al[iu]mini|aluminum|алюмини/gu],
  ["COPPER", /(?<!\p{L})mis(?:den|dir)?(?!\p{L})|\bcopper|(?<!\p{L})мед(?:ь|и|н\p{L}*)(?!\p{L})/gu],
  ["BRASS", /(?<!\p{L})latun|\bbrass\b|латун/gu],
  ["BRONZE", /(?<!\p{L})(?:burunc|bronz)|\bbronze\b|(?<!\p{L})бронз/gu],
  ["CUPRONICKEL", /melxior|cupronickel|мельхиор/gu],
  ["COBALT_CHROME", /kobalt[\s-]?xrom|cobalt[\s-]?chrom|кобальт[\s-]?хром/gu],
  ["IRON", /(?<!\p{L})demir(?:d[ae]n|dir)?(?!\p{L})|\biron\b|(?<!\p{L})желез/gu],
  ["METAL_ALLOY", /(?<!\p{L})erinti|\balloy|(?<!\p{L})сплав/gu],
];
const PLATED_WORDS: [FashionMaterial, RegExp][] = [
  [
    "GOLD_PLATED",
    /qizil(?:la|a|le|e)?\s*(?:suy|ortu|ile\s+ortul|kaplama|cekil|salin)|gold[\s-]*(?:plat|electroplat|filled|layer|coat|dipp|over(?!\p{L})|pvd)|(?:(?:plated|coated|dipped|covered)\s(?:with|in)|pvd|(?<!gold\s|silver\s)plating)\s(?:\S{1,6}\s)?gold|vermeil|позоло[тч]|золот\p{L}{0,4}\s+(?:покрыт|напылен)|покрыт\p{L}{0,4}\s(?:\S{1,6}\s)?золот|напылен\p{L}{0,4}\s(?:\S{1,6}\s)?золот|(?<![\d.,])\d{1,2}\s?(?:k|kt|karat|карат)\s*(?:gp(?!\p{L})|plat(?!in(?!g))|ortu|suy|filled|layer|coat)/gu,
  ],
  [
    "SILVER_PLATED",
    /gumus(?:la|a|le|e)?\s*(?:suy|ortu|ile\s+ortul|kaplama|cekil|salin)|silver[\s-]*(?:plat|electroplat|filled|coat|dipp|over(?!\p{L})|pvd)|(?:(?:plated|coated|dipped|covered)\s(?:with|in)|pvd|(?<!gold\s|silver\s)plating)\s(?:\S{1,6}\s)?silver|посеребр|серебр\p{L}{0,4}\s+(?:покрыт|напылен)|покрыт\p{L}{0,4}\s(?:\S{1,6}\s)?серебр/gu,
  ],
];
const ROSE_GOLD =
  /(?:cehrayi|roz)\s+qizil|rose[\s-]gold|розов\p{L}*\s+(?:золот|позолот)|(?:cehrayi|rose)\s+(?:gold|suy)/u;
const RHODIUM =
  /rodium\p{L}*\s*(?:ortu|suy|kaplama)|rhodium[\s-]*plat|родирован|родиев\p{L}*\s+покрыт/u;
/** Other materials: next to one of these a metal may be only the clasp, so none is chosen. */
const OTHER_MATERIAL =
  /(?<!\p{L})(?:deri|mirvari|kaucuk|silikon|plasti|emal|kristal|muncuq|taxta|agac|suse|keramik|qatran|parca|leather|bead|wood|glass|ceramic|resin|textile|pearl|rubber|silicone|enamel|crystal)|tebii das|natural stone|(?<!\p{L})(?:кож[аеу]|бисер|бусин|дерев|стекл|керами|смол|ткан|жемч|каучук|силикон|пласт|эмал|кристал)|натуральн\p{L}* кам/u;

/** The end of a word that names what a piece is made of: "mirvaridən"; not "mirvarili" (with pearls). */
const MADE = String.raw`(?:lar|ler)?(?:d[ae]n(?:dir)?|d[iu]r)?(?!\p{L})`;
const word = (az: string, other: string) =>
  re(String.raw`(?<!\p{L})(?:(?:${az})${MADE}|(?:${other})(?!\p{L}))`, "g");
/**
 * Materials that are no metal (#640), in this order: an imitation, and a name inside another one, are read first and
 * taken out of the text, so "süni mirvari" is never a pearl.
 */
const PLAIN_WORDS: [FashionMaterial, RegExp][] = [
  [
    "FAUX_PEARL",
    word(
      "suni mirvari|imitasiya mirvari|mirvari imitasiyasi",
      String.raw`(?:imitation|faux|fake|artificial|simulated) pearls?|искусственн\p{L}* жемчуг\p{L}*|имитаци\p{L}* жемчуга`,
    ),
  ],
  [
    "FAUX_LEATHER",
    word(
      "suni deri|eko[ -]?deri",
      String.raw`(?:faux|vegan|pu|eco|artificial)[ -]leather|искусственн\p{L}* кож\p{L}*|экокож\p{L}*|кожзам\p{L}*`,
    ),
  ],
  ["POLYMER_CLAY", word("polimer gil", String.raw`polymer clay|полимерн\p{L}* глин\p{L}*`)],
  ["MOTHER_OF_PEARL", word("sedef", String.raw`mother[ -]of[ -]pearl|nacre|перламутр(?:а|ом)?`)],
  ["TIGER_EYE", word("peleng gozu", String.raw`tiger(?:['’]?s)?[ -]eye|тигров\p{L}* глаз\p{L}*`)],
  ["MOONSTONE", word("ay dasi", String.raw`moonstone|лунн\p{L}* кам\p{L}*`)],
  ["AGATE", word("eqiq", "agate|агат(?:а|ом)?")],
  ["AMETHYST", word("ametist", "amethyst|аметист(?:а|ом)?")],
  ["TURQUOISE", word("firuze", "turquoise|бирюз(?:а|ы|ой)")],
  ["LAPIS_LAZULI", word("lazurit", "lapis(?: lazuli)?|лазурит(?:а|ом)?")],
  ["MALACHITE", word("malaxit", "malachite|малахит(?:а|ом)?")],
  ["JADE", word("yesem", "jade|нефрит(?:а|ом)?")],
  ["ONYX", word("oniks", "onyx|оникс(?:а|ом)?")],
  ["QUARTZ", word("kvars", "quartz|кварц(?:а|ем)?")],
  ["HEMATITE", word("hematit", "hematite|гематит(?:а|ом)?")],
  ["NATURAL_STONE", word("tebii das", String.raw`natural stones?|натуральн\p{L}* кам\p{L}*`)],
  ["PEARL", word("mirvari", String.raw`pearls?|жемчуг(?:а|ом)?`)],
  ["AMBER", word("kehreba", "amber|янтар(?:ь|я|ем)")],
  ["SHELL", word("baliq ?qulagi", String.raw`(?:sea)?shells?|ракуш\p{L}*`)],
  ["SILICONE", word("silikon", "silicone|силикон(?:а)?")],
  ["LEATHER", word("deri", "leather|кож(?:а|и)")],
  ["SILK", word("ipek", "silk|шелк(?:а)?")],
  ["CORD", word("kordon", "cord|шнур(?:а|ок)?")],
  ["TEXTILE", word("parca(?=d)", "textile|fabric|ткань|ткани|текстиль")],
  ["WOOD", word("agac|taxta", "wood|wooden|дерев(?:о|а|янный|янная|янные|янное)")],
  ["GLASS", word("suse", "glass|стекл(?:о|а|янный|янная|янные|янное)")],
  ["CRYSTAL", word("bullur|kristal", "crystal|хрустал(?:ь|я)|кристалл")],
  ["CERAMIC", word("keramika", "ceramic|керамик(?:а|и)")],
  ["ENAMEL", word("emal", "enamel|эмал(?:ь|и)")],
  ["RESIN", word("qatran|epoksid", "resin|смол(?:а|ы)")],
  ["BEADS", word("muncuq", String.raw`beads?|бисер(?:а)?|бусин\p{L}*`)],
];
/** "with pearls", "с жемчугом", "leather box", "amber colour": a part, the packing or a colour. */
const WITH_BEFORE = /(?<!\p{L})(?:with|and|с|со|и|ve|в|под|цвета?|like)\s+$/u;
const NOT_MADE_AFTER =
  /^\s*[-–]?\s*(?:qutu|kise|ucun|reng|vari|kimi|qas|box|pouch|bag|case|colou?r|look|style|effect|cut|clear|watch|saat|цвет|короб|мешоч|цвета)/u;

const NOT_REAL =
  /(?<!\p{L})(?:suni|sintetik|yalanci|saxta|imita|synthetic|artificial|simulated|fake|faux|lab[ -]|искусственн|синтетич|имитац)/u;

/** The one material that is no metal, when the text names no metal at all. */
function plainMaterial(text: string): FashionMaterial | null {
  const found: { what: FashionMaterial; made: boolean }[] = [];
  let rest = text;
  for (const [what, pattern] of PLAIN_WORDS)
    rest = rest.replace(pattern, (m: string, at: number, line: string) => {
      const made =
        !WITH_BEFORE.test(line.slice(Math.max(0, at - 12), at)) &&
        !NOT_MADE_AFTER.test(line.slice(at + m.length, at + m.length + 14));
      found.push({ what, made });
      return " ".repeat(m.length);
    });
  const [first] = found;
  if (!first || !found.every((f) => f.what === first.what && f.made)) return null;
  // "Yalançı firuzə", "synthetic turquoise": not the real thing, and only two imitations have a name of their own.
  const imitation = first.what === "FAUX_PEARL" || first.what === "FAUX_LEATHER";
  return imitation || !NOT_REAL.test(text) ? first.what : null;
}

/** Any word for a precious metal, a colour or a coating too: then the seller says what the piece is. */
const PRECIOUS_NAMED =
  /qizil|gumus|platin|palladi|\bgold|silver|золот|серебр|платин|паллади|vermeil|(?<!\p{L})(?:eyar|ayar|proba|проб)|(?<![\d.,])(?:375|58[35]|750|9[12]6|925|999)(?![\d.,])|\d\s?(?:k|kt)(?!\p{L})|brilyant|almaz|diamond|бриллиант/u;

/** The metals and coatings among the materials: a piece of these is surely no precious metal. */
const SURE_MATERIALS: ReadonlySet<string> = new Set(
  MATERIAL_GROUPS.filter((g) => g.group === "METAL" || g.group === "PLATED")
    .flatMap((g) => [...g.materials] as FashionMaterial[])
    // Silver is often rhodium-plated.
    .filter((m) => m !== "RHODIUM_PLATED"),
);
/**
 * Whether a material alone says that a piece is bijouterie. A pearl or a stone does not: it may be set in gold that
 * the text left out, so only a store of bijouterie gets it filled in.
 */
export const surelyFashion = (m: FashionMaterial) => SURE_MATERIALS.has(m);

/** Base metals the text names, each once. */
const baseMetals = (text: string) => [...new Set(mentions(text, MATERIAL_WORDS))];

/**
 * The one metal of a bijouterie piece. Two metals ("polad, qızıl suyuna"), another material or a
 * precious metal next to it leave the choice to the seller.
 */
function material(text: string): FashionMaterial | null {
  // "Gold over silver" is gilded silver, no bijouterie metal.
  const metal =
    PRECIOUS_NAMED.test(text) || MATERIAL_WORDS.some(([, pattern]) => text.search(pattern) >= 0);
  const plain = metal || RHODIUM.test(text) ? null : plainMaterial(text);
  if (plain) return plain;
  if (IMITATION.test(text) || /over\s+(?:sterling\s+|925\s+)?silver/u.test(text)) return null;
  const plated = PLATED_WORDS.filter(([, pattern]) => text.search(pattern) >= 0).map(([m]) =>
    m === "GOLD_PLATED" && ROSE_GOLD.test(text) ? ("ROSE_GOLD_PLATED" as const) : m,
  );
  const found = [...new Set([...baseMetals(text), ...plated])];
  // Rhodium covers silver as often as brass: only alone, and only for a store of bijouterie (surelyFashion).
  if (found.length === 0 && RHODIUM.test(text) && !PRECIOUS_NAMED.test(text))
    return "RHODIUM_PLATED";
  if (found.length !== 1 || OTHER_MATERIAL.test(text)) return null;
  return mentions(text, METAL_WORDS).length === 0 ? found[0] : null;
}

/** Gold karats as finenesses: 9K = 375, 14K = 585, 18K = 750, 22K = 916, 24K = 999. */
const KARAT: Record<string, number> = { "9": 375, "14": 585, "18": 750, "22": 916, "24": 999 };
const KARAT_RE = /(?<![\d.,])(9|14|18|22|24)\s?(?:k|kt|karat|карат)(?![\p{L}\p{N}])/gu;
/** A bare "585" counts only on a line that names a metal or the word for fineness. */
const FINENESS_WORD =
  /eyar|ayar|proba|проб|fineness|hallmark|damga|qizil|gold|золот|gumus|silver|серебр|platin|платин|palladi|паллади/u;

/** "model 750", "kod 925", "ölçü 750": a number of something else. */
const LABELLED_NUMBER =
  /(?:model\p{L}*|kod\p{L}*|code|sku|art\p{L}*|olcu\p{L}*|size|модель|код|арт\p{L}*|размер|№)\s*[.:#№-]?\s*$/u;

type FinenessFound = { value: number; gold?: boolean; part: string };

/** Karats, and three-digit finenesses that stand alone on a line with a metal or fineness word. */
function finenessNumbers(text: string): FinenessFound[] {
  // Prices, weights (also labelled ones without a unit) are blanked out first.
  let rest = text;
  for (const source of [PRICE_AFTER, PRICE_BEFORE, PRICE_LABEL, WEIGHT_LABEL, WEIGHT_UNIT])
    rest = rest.replace(re(source, "g"), (s) => " ".repeat(s.length));
  const found: FinenessFound[] = [];
  for (const line of rest.split("\n"))
    for (const part of line.split(CLAUSE)) {
      for (const m of part.matchAll(KARAT_RE)) found.push({ value: KARAT[m[1]], gold: true, part });
      if (!FINENESS_WORD.test(line)) continue;
      for (const m of part.matchAll(/(?<![\d.,])(\d{3})(?![\d]|[.,]\d)/gu)) {
        const at = m.index ?? 0;
        if (UNIT_AFTER.test(part.slice(at + m[0].length))) continue;
        const isFineness = /^[\s-]*(?:eyar|ayar|proba|проб)/u.test(part.slice(at + m[0].length));
        if (!isFineness && LABELLED_NUMBER.test(part.slice(0, at))) continue;
        found.push({ value: Number(m[1]), part });
      }
    }
  // The same number said again in the same part adds nothing.
  return [...new Map(found.map((f) => [`${f.value} ${f.gold ?? ""} ${f.part}`, f])).values()];
}

const PLATING_OF: Partial<Record<MetalType, RegExp>> = {
  GOLD: re(PLATED_WORDS[0][1].source),
  SILVER: re(PLATED_WORDS[1][1].source),
};

/** "Qızıl rəngli üzük, 18K", "gold tone": a colour; not "qızıl rəngi: sarı". */
const COLOUR_OF: Partial<Record<MetalType, RegExp>> = {
  GOLD: /(?:qizil|gold)[\s-]*(?:rengli|rengde|tone|colou?red)/u,
  SILVER: /(?:gumus|silver)[\s-]*(?:rengli|rengde|tone|colou?red)/u,
};

/** Any word of a coating or a colour, wherever it stands. */
const COATING_ANYWHERE =
  /plated|plating|electropl|layer|filled|coat|dipp|vermeil|gild|gilt|(?<!\p{L})pvd|(?<!\p{L})(?:suyu(?:na?)?(?!\p{L})|suyun[ad]|suya\s+(?:cekil|salin)|ortuk|ortuyu|ortul|kapla|uzlen|tebeqe|cekil(?!is)|salin|rengli|rengde|rengin)|(?<!\p{L})tone|colou?red|покрыт|напылен|гальван|позоло|цвета/u;
/** Rhodium on white gold and coloured stones say nothing about gilding. */
const NOT_GILDING =
  /(?:rodi|rhodium|роди)\p{L}*[\s-]+(?:ile\s+)?\p{L}+|\p{L}+\s*(?:[:\-–—]\s*|(?:with|in)\s+)?(?:rodi|rhodium|роди)\p{L}*|(?:rengli|colou?red)\s+(?:das|qas|sirkon|zirkon|brilyant|stone|gem|diamond|crystal)\p{L}*/gu;
const GOLD_NAMED =
  /qizil|gold|золот|(?<![\d.,])(?:9|14|18|22|24)\s?(?:k|kt|karat|карат)(?![\p{L}\p{N}])/u;
/**
 * Whether gold may be only the coating of silver or a base metal (#617). Named before the gold, that metal is what
 * the piece is made of ("Gümüş üzük, 18K qızıl ..."), whatever words follow; named after it, a coating word decides.
 * Then gold is never filled in and the seller chooses.
 */
function maybeGilded(sure: string, folded: string): boolean {
  const under: [string, RegExp][] = [
    ...METAL_WORDS.filter(([m]) => m === "SILVER"),
    ...MATERIAL_WORDS,
  ];
  const parts = sure.split(";");
  const named = parts.findIndex((part) => mentions(part, under).length > 0);
  if (named < 0) return false;
  const gold = parts.findIndex((part) => GOLD_NAMED.test(part));
  const at = Math.min(...under.map(([, w]) => parts[named].search(w)).filter((n) => n >= 0));
  if (named < gold || (named === gold && at < parts[named].search(GOLD_NAMED))) return true;
  return COATING_ANYWHERE.test(folded.replace(NOT_GILDING, " "));
}

function metalAndFineness(
  text: string,
  finenesses: AutofillFineness[],
): { metal: MetalType | null; fineness: string | null } {
  const none = { metal: null, fineness: null };
  if (IMITATION.test(text) || COSTUME.test(text)) return none;
  const words = [...new Set(mentions(text, METAL_WORDS))];
  const base = mentions(text, MATERIAL_WORDS).length > 0;
  // "18K qızıl örtük", "gold plated ring, 18K": the fineness of the coating. Next to a coating of a metal
  // a number is the piece's own only in a part that names the metal itself.
  const ofCoating = (metal: MetalType, part: string) => {
    const coating = PLATING_OF[metal];
    if (!coating?.test(text) && !COLOUR_OF[metal]?.test(text)) return false;
    return coating?.test(part) || !mentions(part, METAL_WORDS).includes(metal);
  };
  const read = new Map<string, AutofillFineness>();
  for (const c of finenessNumbers(text)) {
    const options = finenesses.filter(
      (f) =>
        f.fineness === c.value && (!c.gold || f.metal === "GOLD") && !ofCoating(f.metal, c.part),
    );
    const mine = words.length > 0 ? options.filter((f) => words.includes(f.metal)) : options;
    // "Qızıl sırğa 925": the word and the number disagree, so neither is trusted.
    if (words.length > 0 && mine.length === 0 && options.length > 0) return none;
    // Without a metal word the number must belong to one metal only (999 is gold or silver).
    if (mine.length !== 1) continue;
    // Next to steel or brass the number must stand with its own metal: "qızıl üzük 585, polad ...".
    if (base) {
      const metals = mentions(c.part, METAL_WORDS);
      const own = metals.length === 1 && metals[0] === mine[0].metal;
      const start = text.indexOf(c.part.trim());
      const first = start < 0 || mentions(text.slice(0, start), MATERIAL_WORDS).length > 0;
      if (!own || first || mentions(c.part, MATERIAL_WORDS).length > 0) return none;
    }
    read.set(mine[0].value, mine[0]);
  }
  const found = [...read.values()];
  if (found.length === 1) return { metal: found[0].metal, fineness: found[0].value };
  // "14K və ya 18K": gold, but which fineness is the seller's to say.
  if (found.length > 1)
    return found.every((f) => f.metal === found[0].metal)
      ? { metal: found[0].metal, fineness: null }
      : none;
  // Without a fineness, "polad üzük, qızıl detallı" or "qızıl və gümüş" does not say which one it is.
  return words.length === 1 && !base ? { metal: words[0], fineness: null } : none;
}

/** Who it is for: anywhere in the text ("Uşaqlar üçün"), but not "uşaqlardan uzaq saxlayın". */
const KIDS = /(?<!\p{L})usaq(?!\p{L}*dan)|\bkids?\b|(?<!from )\bchild|детск/u;
const MEN = /(?<!\p{L})kisi|\bmen'?s\b|мужск/u;
const WOMEN = /(?<!\p{L})qadin|\bwom[ae]n|женск/u;
/** "dəsti", "set"; not "dəstək" (support) or "set with diamonds". */
const SET =
  /(?<!\p{L})dest(?:i|ini|in|de|den|ler\p{L}*)?(?!\p{L})|\bset\b(?! (?:with|in)\b)|(?<!(?<!\p{L})в )комплект|гарнитур/u;
const RING = /(?<!\p{L})uzu[ky]|\brings?\b|кольц/u;

/** Pieces by category. An engagement or wedding word counts only next to a ring. */
const PIECES: [string, RegExp][] = [
  [
    "nisan-uzukleri",
    /(?<!\p{L})nisan\s+uzu[ky]|engagement\s+(?:ring|band)|помолвочн\p{L}{0,4}\s+кольц/u,
  ],
  [
    "toy-uzukleri",
    /(?<!\p{L})toy\s+uzu[ky]|(?<!\p{L})alyans|wedding\s+(?:ring|band)|обручальн\p{L}{0,4}\s+кольц/u,
  ],
  ["broslar", /(?<!\p{L})bros|brooch|брош/u],
  ["asqilar", /(?<!\p{L})asqi|pendant|кулон|подвес/u],
  ["zencirler", /zencir|\bchain|цепь|цепоч/u],
  ["sirgalar", /sirga|earring|серьг/u],
  ["ayaq-qolbaqlari", /ayaq\s+(?:qolba|bilerz)|xalxal|anklet|браслет\p{L}{0,4}\s+на\s+ногу/u],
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
  // "Dəst halında deyil" is no set, "kişi üçün hədiyyə" is no men's piece.
  const said = (part: string) =>
    part
      .split(CLAUSE)
      .filter((p) => !DENIED.test(p))
      .join("\n");
  const men = said(text)
    .split("\n")
    .filter((p) => !/hediyye|gift|подар/u.test(p))
    .join("\n");
  const offered = (slug: string) => (categories.some((c) => c.value === slug) ? slug : null);
  const inTitle = pieces(title);
  if (KIDS.test(said(text))) return offered("usaq-zergerliyi");
  if (inTitle.length === 1 && inTitle[0] === "zaponkalar") return offered("zaponkalar");
  if (MEN.test(men) && !WOMEN.test(text)) return offered("kisi-zergerliyi");
  for (const [part, found] of [
    [title, inTitle],
    [text, pieces(text)],
  ] as const) {
    if (SET.test(said(part))) return offered("destler");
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
  const sure = stated(folded);
  const read = metalAndFineness(sure, options.finenesses);
  const { metal, fineness } =
    read.metal === "GOLD" && maybeGilded(sure, folded) ? { metal: null, fineness: null } : read;
  return {
    name: title,
    category: category(folded, fold(title ?? ""), options.categories),
    metal,
    material: metal ? null : material(sure),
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
