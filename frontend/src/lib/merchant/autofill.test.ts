import { describe, expect, it } from "vitest";
import { filledFields, readProductText, type AutofillFineness } from "./autofill";

const categories = [
  { value: "nisan-uzukleri", label: "Nişan üzükləri" },
  { value: "toy-uzukleri", label: "Toy üzükləri" },
  { value: "sirgalar", label: "Sırğalar" },
  { value: "zencirler", label: "Zəncirlər" },
  { value: "asqilar", label: "Asqılar" },
  { value: "qolbaqlar", label: "Qolbaqlar" },
  { value: "destler", label: "Dəstlər" },
  { value: "broslar", label: "Broşlar" },
  { value: "kisi-zergerliyi", label: "Kişi zərgərliyi" },
  { value: "usaq-zergerliyi", label: "Uşaq zərgərliyi" },
  { value: "diger-uzukler", label: "Digər üzüklər" },
  { value: "ayaq-qolbaqlari", label: "Ayaq qolbaqları" },
  { value: "zaponkalar", label: "Zaponkalar" },
];

const finenesses: AutofillFineness[] = [
  { value: "1", metal: "GOLD", fineness: 375 },
  { value: "2", metal: "GOLD", fineness: 585 },
  { value: "3", metal: "GOLD", fineness: 750 },
  { value: "8", metal: "GOLD", fineness: 916 },
  { value: "4", metal: "GOLD", fineness: 999 },
  { value: "5", metal: "SILVER", fineness: 925 },
  { value: "10", metal: "SILVER", fineness: 999 },
  { value: "6", metal: "PLATINUM", fineness: 950 },
];

const read = (text: string) => readProductText(text, { categories, finenesses });

describe("reading a product's text", () => {
  it("fills every field of an Azerbaijani catalog page", () => {
    const a = read(
      [
        "Leyla — qızıl nişan üzüyü",
        "Əyar 585, çəki 3,2 q",
        "Qiymət: 1 250,50 AZN",
        "Ağ brilyantlı klassik nişan üzüyü. Ölçü 16-18 hazırdır.",
      ].join("\n"),
    );
    expect(a).toEqual({
      name: "Leyla — qızıl nişan üzüyü",
      category: "nisan-uzukleri",
      metal: "GOLD",
      material: null,
      fineness: "2",
      weight: "3.2",
      price: "1250.50",
      description: "Ağ brilyantlı klassik nişan üzüyü. Ölçü 16-18 hazırdır.",
    });
    expect(filledFields(a)).toEqual([
      "name",
      "category",
      "metal",
      "fineness",
      "weight",
      "price",
      "description",
    ]);
  });

  it("reads English and Russian words and karats", () => {
    expect(read("Gold pendant 18K\n2.4 g\n₼ 640")).toMatchObject({
      category: "asqilar",
      metal: "GOLD",
      fineness: "3",
      weight: "2.4",
      price: "640",
    });
    expect(read("Серьги серебро 925\nВес: 5,5\n180 манат")).toMatchObject({
      category: "sirgalar",
      metal: "SILVER",
      fineness: "5",
      weight: "5.5",
      price: "180",
    });
  });

  it("takes the metal from a fineness that belongs to one metal only", () => {
    expect(read("Sırğa 925 əyar")).toMatchObject({ metal: "SILVER", fineness: "5" });
    expect(read("Üzük 999")).toMatchObject({ metal: null, fineness: null });
    expect(read("Gümüş üzük 999")).toMatchObject({ metal: "SILVER", fineness: "10" });
  });

  it("never reads a price, a weight or a size as a fineness", () => {
    expect(read("Qolbaq\n585 AZN\n750 q")).toMatchObject({
      fineness: null,
      price: "585",
      weight: "750",
    });
    expect(read("Qızıl zəncir 500 mm")).toMatchObject({ metal: "GOLD", fineness: null });
  });

  it("prefers who the piece is for over the piece itself", () => {
    expect(read("Uşaq sırğası, qızıl 585").category).toBe("usaq-zergerliyi");
    expect(read("Kişi üzüyü").category).toBe("kisi-zergerliyi");
    expect(read("Sırğa və üzük dəsti").category).toBe("destler");
  });

  it("leaves a parent-only word without a category", () => {
    expect(read("Qızıl üzük 585").category).toBeNull();
    expect(read("Boyunbağı").category).toBeNull();
  });

  it("only suggests categories the form offers", () => {
    expect(
      readProductText("Gold bracelet", { categories: categories.slice(0, 2), finenesses }).category,
    ).toBeNull();
  });

  it("does not see the English word 'ring' inside 'earring' as a ring category", () => {
    expect(read("Silver earrings 925").category).toBe("sirgalar");
  });

  it("returns nothing for an empty page", () => {
    expect(filledFields(read(""))).toEqual([]);
    expect(filledFields(read("  \n 12 \n"))).toEqual([]);
  });

  it("shortens a long description at a sentence end", () => {
    const long = Array.from({ length: 60 }, (_, i) => `Cümlə nömrə ${i} burada bitir.`).join(" ");
    const d = read(`Ad\n${long}`).description!;
    expect(d.length).toBeLessThanOrEqual(1000);
    expect(d.endsWith(".")).toBe(true);
  });
});

describe("reading pasted social text without confident wrong fills (#330 review)", () => {
  it("never reads a phone number as a fineness or a metal", () => {
    expect(read("Sırğa\nWhatsApp 055 585 12 34\n450 AZN")).toMatchObject({
      metal: null,
      fineness: null,
      price: "450",
    });
    expect(read("Qızıl sırğa 585\nƏlaqə: +994 50 750 12 34")).toMatchObject({
      metal: "GOLD",
      fineness: "2",
    });
    expect(read("Üzük, əlaqə 050-375-12-34")).toMatchObject({ fineness: null });
  });

  it("never reads a labelled price as a fineness", () => {
    expect(read("Üzük 17 ölçü\nQiymət: 750")).toMatchObject({
      metal: null,
      fineness: null,
      price: "750",
    });
    const a = read("Qiymət: 375\nQolbaq");
    expect(a).toMatchObject({ metal: null, fineness: null, price: "375", name: "Qolbaq" });
  });

  it("reads a bare fineness only next to a metal or fineness word", () => {
    expect(read("Model 585")).toMatchObject({ metal: null, fineness: null });
    expect(read("Model 585 əyar")).toMatchObject({ metal: "GOLD", fineness: "2" });
    expect(read("Кольцо проба 585")).toMatchObject({ metal: "GOLD", fineness: "2" });
  });

  it("does not join a fineness and a price into one number", () => {
    expect(read("Qızıl üzük 585 450 AZN")).toMatchObject({
      metal: "GOLD",
      fineness: "2",
      price: "450",
    });
    expect(read("Qızıl üzük 585\n1 250 AZN").price).toBe("1250");
  });

  it("does not read a year as grams", () => {
    expect(read("Кольцо золото 585\nКоллекция 2025 г.\n3,1 г").weight).toBe("3.1");
    expect(read("Кольцо золото 585, новинка 2024 г.").weight).toBeNull();
    expect(read("Üzük 2025 il kolleksiyası").weight).toBeNull();
  });

  it("prefers a labelled weight and ignores unlabelled weights over 1000 g", () => {
    expect(read("Qızıl qolbaq 585 1,5 q\nÇəki: 7,4").weight).toBe("7.4");
    expect(read("Qolbaq 1500 q").weight).toBeNull();
  });

  it("does not read a plating as the metal", () => {
    expect(read("Gold plated silver earrings 925")).toMatchObject({
      metal: "SILVER",
      fineness: "5",
    });
    expect(read("Qızıl suyuna salınmış gümüş sırğa 925")).toMatchObject({
      metal: "SILVER",
      fineness: "5",
    });
    expect(read("Серебро 925 с позолотой")).toMatchObject({ metal: "SILVER", fineness: "5" });
  });

  it("leaves the metal empty when the metal word and the fineness disagree", () => {
    expect(read("Qızıl sırğa 925")).toMatchObject({ metal: null, fineness: null });
  });

  it("keeps label and contact lines out of the name and the description", () => {
    const a = read(
      [
        "Qiymət: 375",
        "Gümüş qolbaq",
        "Çəki: 7,4",
        "Zərif gündəlik qolbaq, hər geyimə uyğundur.",
        "Əlaqə: +994 50 123 45 67",
        "#qolbaq #gumus",
      ].join("\n"),
    );
    expect(a.name).toBe("Gümüş qolbaq");
    expect(a.description).toBe("Zərif gündəlik qolbaq, hər geyimə uyğundur.");
  });

  it("takes the name of one-line text from before the first comma or digit", () => {
    expect(read("Leyla — qızıl nişan üzüyü, 585 əyar, 3,2 q, 1 250 AZN")).toMatchObject({
      name: "Leyla — qızıl nişan üzüyü",
      category: "nisan-uzukleri",
      metal: "GOLD",
      fineness: "2",
      weight: "3.2",
      price: "1250",
      description: null,
    });
  });

  it("still reads the cases that were right", () => {
    expect(read("Qızıl üzük 585 əyar, 3,2 q, 450 AZN")).toMatchObject({
      metal: "GOLD",
      fineness: "2",
      weight: "3.2",
      price: "450",
    });
    expect(read("Silver ring 925, 4.1 g, 120 ₼")).toMatchObject({
      metal: "SILVER",
      fineness: "5",
      weight: "4.1",
      price: "120",
    });
    expect(read("Серьги золото 750 2,8 г 900 манат")).toMatchObject({
      metal: "GOLD",
      fineness: "3",
      weight: "2.8",
      price: "900",
    });
    expect(read("Üzük 14k 2,5gr 300azn")).toMatchObject({
      metal: "GOLD",
      fineness: "2",
      weight: "2.5",
      price: "300",
    });
    expect(read("Ring 18 K white gold 3.0 g")).toMatchObject({ metal: "GOLD", fineness: "3" });
    expect(filledFields(read("17 ölçü"))).toEqual(["name"]);
    expect(read("25.11.2026")).toMatchObject({ fineness: null, weight: null, price: null });
  });
});

describe("follow-up of the #330 re-review", () => {
  it("never takes a label or a single word as a one-line name", () => {
    expect(read("Çəki: 12 q, 925 gümüş").name).toBeNull();
    expect(read("Gold 585 chain 1500 g").name).toBeNull();
    expect(read("Model 2025 il, qızıl üzük 4 q").name).toBeNull();
    expect(read("Qiymət 450, qızıl üzük").name).toBeNull();
    expect(read("Dəst: qızıl üzük proba 585, 4 q").name).toBe("Dəst: qızıl üzük");
    expect(read("Gümüş sırğa əyar 925, 3 q").name).toBe("Gümüş sırğa");
  });

  it("does not let hashtags decide the metal or the category", () => {
    expect(read("Sırğa 3 q\n#qizil #uzuk")).toMatchObject({ metal: null, category: "sirgalar" });
    expect(read("Yeni model\n#gumus #sirga")).toMatchObject({ metal: null, category: null });
  });
});

describe("only what the text says (#594)", () => {
  it.each([
    ["Titan alyans\n120 AZN", "TITANIUM", "toy-uzukleri"],
    ["Volfram nişan üzüyü", "TUNGSTEN", "nisan-uzukleri"],
    ["Paslanmayan polad qolbaq, 316L", "STAINLESS_STEEL", "qolbaqlar"],
    ["Polad zəncir, qızılı rəng", "STAINLESS_STEEL", "zencirler"],
    ["Mis sırğa", "COPPER", "sirgalar"],
    ["Bürünc sırğa", "BRONZE", "sirgalar"],
    ["Titanium wedding band", "TITANIUM", "toy-uzukleri"],
    ["Обручальное кольцо из вольфрама", "TUNGSTEN", "toy-uzukleri"],
    ["Стальные запонки", "STAINLESS_STEEL", "zaponkalar"],
    ["Qızıl suyuna salınmış ayaq qolbağı", "GOLD_PLATED", "ayaq-qolbaqlari"],
  ])("reads the material and the category of %j", (text, material, category) => {
    expect(read(text)).toMatchObject({ metal: null, material, category });
  });

  it.each([
    "Polad sırğa, qızıl detallı",
    "Polad sırğa, qızıl suyuna",
    "Dəri qolbaq, polad qıfıl",
    "Titan ərintisi üzük",
    "Polad deyil",
    "Titan rəngli üzük",
    "Misal üçün üzük",
  ])("leaves metal and material empty for %j", (text) => {
    expect(read(text)).toMatchObject({ metal: null, material: null, fineness: null });
  });

  it.each(["Qızılı qolbaq", "Golden bracelet", "Qızıl deyil", "Qızıl və gümüş üzük", "Не золото"])(
    "does not call %j gold",
    (text) => {
      expect(read(text).metal).toBeNull();
    },
  );

  it("keeps a precious metal its fineness confirms", () => {
    expect(read("Gümüş üzük 925, qızıl suyuna")).toMatchObject({ metal: "SILVER", material: null });
    expect(read("Qızıl üzük 585, polad qutuda")).toMatchObject({ metal: "GOLD", material: null });
  });

  it.each([
    ["Müştəri dəstəyi 24 saat", null],
    ["Keyfiyyət nişanı olan sırğa", "sirgalar"],
    ["Toy sırğası", "sirgalar"],
    ["Nişan və toy üzüyü", "toy-uzukleri"],
    ["Üzük və sırğa", null],
    ["Sırğa\nQolbaqlarımızla da gözəl görünür", "sirgalar"],
    ["Sırğa\nUşaqlardan uzaq saxlayın", "sirgalar"],
    ["Kişi və qadın üçün qolbaq", "qolbaqlar"],
    ["Zəncirli asqı", "asqilar"],
    ["Ring set with zircon", null],
  ])("reads the category of %j as %j", (text, category) => {
    expect(read(text).category).toBe(category);
  });
});

/** The same texts as backend `DraftSuggestionsTests` (#598). */
const PRICES_AND_WEIGHTS: [string, string | null, string | null][] = [
  ["Köhnə qiymət: 500 AZN\nYeni qiymət: 350 AZN", "350", null],
  ["Старая цена 500 манат, новая цена 350 манат", "350", null],
  ["Endirim 50 AZN, qiymət 450 AZN", "450", null],
  ["Çatdırılma 5 AZN. Qiymət 120 AZN", "120", null],
  ["Üzük 120 AZN, 5 AZN çatdırılma", "120", null],
  ["Qiymət: 100 USD", null, null],
  ["Цена: 5000 руб", null, null],
  ["Üzük ölçü 17 450 AZN", null, null],
  ["Üzük № 12 450 AZN", null, null],
  ["Üzük 300-500 AZN", null, null],
  ["Üzük 300 AZN, sırğa 200 AZN", null, null],
  ["Brilyant 0,25 q, qızıl üzük 585, 3,2 q", null, "3.2"],
  ["Вес камня 0,3 г, вес изделия 4 г", null, "4"],
  ["Çəki: 500 mq", null, null],
  ["Üzüklər 4,00 q və 5,29 q", null, null],
  ["Brilyant üzük 3,2 q", null, "3.2"],
  ["Qiymət: 1 250 AZN\nÇəki: 3,2 q", "1250", "3.2"],
];

describe("follow-up of the #595 review", () => {
  it.each(PRICES_AND_WEIGHTS)("reads the price and the weight of %j", (text, price, weight) => {
    expect(read(text)).toMatchObject({ price, weight });
  });

  it.each([
    // The fineness of a coating (#596).
    "Stainless steel ring\n18K gold plated\n45 AZN",
    "Stainless steel ring 18K, gold plated",
    "Paslanmayan polad boyunbağı, 18K qızıl örtük",
    "Paslanmayan polad sırğa\n18K qızıl suyuna salınıb",
    "Brass earrings, 14k gold plated",
    "Latun üzük\nQızıl örtük 750 əyar",
    "Серьги, сталь, позолота 18K",
    "Кольцо, сталь с позолотой 750 пробы",
    "18K gold-plated earrings",
    "Polad üzük, 14K qızıl detallı",
    // Imitations, denials and shop names (#597).
    "Imitation gold ring",
    "Fake gold chain",
    "Yalançı qızıl zəncir",
    "Имитация золота, кольцо",
    "Серьги под золото",
    "Серьги цвета золота",
    "Серьги, покрытие золото",
    "Qızıl ilə örtülmüş sırğa",
    "Qızıl kaplama kolye",
    "Qızılvari sırğa",
    "Gümüş kimi parlayır, qaralmır. Sırğa",
    "Bu üzük qızıl və ya gümüş deyil",
    "Qızıl olmayan üzük",
    "Not made of gold",
    "Не из золота",
    "Nickel silver ring",
    "German silver ring",
    "Tibetan silver bracelet",
    "Gold Baku mağazası\nSırğa",
    "www.goldshop.az sırğa",
    "Üzük\nİnstagram: @gold_baku",
  ])("does not read a precious metal from %j", (text) => {
    expect(read(text)).toMatchObject({ metal: null, fineness: null });
  });

  it.each([
    "Эти серьги стали хитом",
    "Mirvari sırğa, polad iynə",
    "Kauçuk qolbaq, polad qıfıl",
    "Pearl bracelet with steel clasp",
    "Mis və nikel yoxdur, sırğa",
    "Polad qutuda qolbaq",
    "Titanik asqı",
  ])("does not read a material from %j", (text) => {
    expect(read(text).material).toBeNull();
  });

  it("keeps the real metal next to a coating or a box", () => {
    expect(read("Gümüş üzük 925, 14K qızıl suyuna")).toMatchObject({
      metal: "SILVER",
      fineness: "5",
    });
    expect(read("Кольцо из нержавеющей стали").material).toBe("STAINLESS_STEEL");
  });

  it("leaves the fineness empty when there are two, or the number is a model", () => {
    for (const text of [
      "14K və ya 18K qızıl üzük",
      "Qızıl 585 və 750 əyar mövcuddur",
      "Qızıl üzük, model 750",
    ])
      expect(read(text)).toMatchObject({ metal: "GOLD", fineness: null });
    expect(read("Gümüş üzük kod 925")).toMatchObject({ metal: "SILVER", fineness: null });
  });

  it("reads the piece, not the box, a denied set or a gift for him", () => {
    for (const text of [
      "В комплекте коробка\nСерьги",
      "Dəst halında deyil, sırğa",
      "Kişi üçün hədiyyə: sevgilinizə sırğa",
    ])
      expect(read(text).category).toBe("sirgalar");
  });
});

describe("follow-up of the #607 review", () => {
  it.each([
    "Gold plated ring, 18K",
    "Gold plated ring\n18K\n45 AZN",
    "Qızıl örtüklü üzük\nƏyar: 750",
    "Qızıl suyuna salınmış sırğa\nƏyar 585\n45 AZN",
    "Позолоченное кольцо, 18K",
    "Позолоченные серьги\n750 проба",
    "18K gold coated earrings",
    "18K gold dipped necklace",
    "18K gold over silver earrings",
    "Ring, 18K PVD gold coating, steel",
    "Üzərinə qızıl çəkilmiş üzük 18K",
    "Qızılla örtülmüş üzük 750",
    "Серьги, покрытые золотом 18K",
    "Кольцо с покрытием золотом 750 пробы",
    "Ring plated in 18K gold",
    "Gümüş suyuna salınmış üzük\nƏyar 925",
    "Silver plated ring, 925",
  ])("names no precious metal for a coating: %s", (text) => {
    expect(read(text)).toMatchObject({ metal: null, fineness: null });
  });

  it("keeps the metal of a real gold or silver piece", () => {
    expect(read("Gümüş üzük 925, 14K qızıl suyuna")).toMatchObject({
      metal: "SILVER",
      fineness: "5",
    });
    expect(read("Qızıl üzük 585, polad qutuda")).toMatchObject({ metal: "GOLD", fineness: "2" });
    // "Çəkisi" is the weight, not a coating.
    expect(read("Üzük 585, qızıl çəkisi 3,2 q")).toMatchObject({ metal: "GOLD", fineness: "2" });
  });

  it.each<[string, string | null, string | null]>([
    ["Qiymət 500 AZN, endirimdən sonra 350 AZN", "350", null],
    ["Qiymət 500 AZN, endirim qiyməti 350 AZN", "350", null],
    ["Endirim qiyməti: 350 AZN\nQiymət: 500 AZN", "350", null],
    ["Price 500 AZN, after discount 350 AZN", "350", null],
    ["Цена 500 манат, после скидки 350 манат", "350", null],
    ["Üzük 500 AZN, 350 AZN endirimdən sonra", "350", null],
    ["Üzük 500 AZN endirimdən sonra 350 AZN", "350", null],
    ["Çatdırılma: Bakı 5 AZN, rayonlar 10 AZN\nQiymət: soruşun", null, null],
    ["Çatdırılma 5 AZN, qiymət 120 AZN", "120", null],
    ["Üzük 1 qram 150 AZN", null, null],
    ["Qızıl üzük, 150 AZN/q, çəki 3,2 q", null, "3.2"],
    ["Üzük 3,2 q 450 AZN", "450", "3.2"],
    ["Zümrüd 0,4 q, qızıl üzük 585", null, null],
    ["Yaqut: 0,3 q\nQızıl üzük 585", null, null],
    ["Изумруд 0,3 г, золотое кольцо 585", null, null],
    ["Emerald 0.4 g, gold ring 585", null, null],
    ["Qızıl üzük 585, 0,3 q brilyant", null, null],
    ["Brilyant (0,25 q), qızıl üzük 585", null, null],
    ["Daşın ümumi çəkisi 0,3 q\nQızıl üzük 585", null, null],
    ["Qızıl üzük 3,2 q brilyant qaşlı", null, "3.2"],
    ["Qızıl üzük 3,2 q, zümrüd 0,4 q", null, "3.2"],
  ])("reads only the piece's own price and weight: %s", (text, price, weight) => {
    expect(read(text)).toMatchObject({ price, weight });
  });
});

describe("follow-up of the #610 review: text line by line", () => {
  it.each<[string, string | null, string | null]>([
    ["Üzük\nMetal: gümüş\nÖrtük: rodium\nƏyar: 925", "SILVER", "5"],
    ["Gümüş üzük\nMetal: gümüş\nÖrtük: rodium\nƏyar: 925", "SILVER", "5"],
    ["Üzük\nMetal: ağ qızıl\nÖrtük: rodium\nƏyar: 585", "GOLD", "2"],
    ["Кольцо\nМеталл: серебро\nПокрытие: родий\nПроба: 925", "SILVER", "5"],
    ["Üzük\nMetal: gümüş\nÖrtük: 18K qızıl\nƏyar: 925", "SILVER", "5"],
    ["Üzük\nMaterial: polad\nÖrtük: 18K qızıl", null, null],
    ["Кольцо\nМатериал: сталь\nПокрытие: золото 18K", null, null],
    ["Üzük\nÖrtük: 18K qızıl", null, null],
    ["Ring\nMaterial: Silver\nPlating: rhodium\nFineness: 925", "SILVER", "5"],
    ["Qızıl üzük\nƏyar: 585\nÇəki: 3,2 q\nQiymət: 450 AZN", "GOLD", "2"],
    ["Üzük\nƏyar: 585\nÇəki: 3,2 q", "GOLD", "2"],
    ["Ring, 18K plated", null, null],
    ["18K örtüklü üzük", null, null],
    ["14K suyuna salınmış sırğa", null, null],
    ["Qızıl rəngli üzük, 18K", null, null],
    ["Gold tone ring, 18K", null, null],
    ["18K gold layered necklace", null, null],
    ["Ring 18K GP", null, null],
    ["Кольцо с напылением золота 585", null, null],
    ["No 12 qızıl üzük", "GOLD", null],
    ["Platin üzük 950", "PLATINUM", "6"],
    ["Qızıl üzük, rəngi sarı\nƏyar 585", "GOLD", "2"],
  ])("reads the metal of the piece, not of its coating: %s", (text, metal, fineness) => {
    expect(read(text)).toMatchObject({ metal, fineness });
  });

  it("does not turn rhodium-plated silver into a plated bijouterie piece", () => {
    expect(read("Üzük\nMetal: gümüş\nÖrtük: rodium").material).toBeNull();
  });

  it.each<[string, string | null, string | null]>([
    ["Gümüş üzük 925\n4,1 q\nSirkon daş\n60 AZN", "60", "4.1"],
    ["Qızıl üzük\nƏyar: 585\nÇəkisi: 3,2 q\nDaş: brilyant", null, "3.2"],
    ["Qızıl üzük\nƏyar: 585\nÇəkisi: 3,2 q\nDaşlar: 5 ədəd, 0,3 q", null, "3.2"],
    ["350 AZN endirimdən sonra\n500 AZN", "350", null],
    ["Endirim qiymətdən 50 AZN, qiymət 500 AZN", "500", null],
    ["Çatdırılma: Bakı 5 AZN\nRayonlar 10 AZN\nQiymət: soruşun", null, null],
    ["Qızıl sırğa 585, 1,0 q 150 AZN", "150", "1.0"],
    ["Üzük 450 AZN\nÇatdırılma pulsuz", "450", null],
    ["Üzük 450 AZN, çatdırılma pulsuz", "450", null],
    ["Üzük 450 AZN çatdırılma var", "450", null],
    ["Çəki 1 q\n150 AZN", "150", "1"],
  ])("reads price and weight within their lines: %s", (text, price, weight) => {
    expect(read(text)).toMatchObject({ price, weight });
  });
});

describe("phrases cut by a line break and lines of their own (#615, #616)", () => {
  it.each<[string, string | null, string | null]>([
    ["Gümüş üzük, 18K qızıl\nsuyuna salınmış\nÇəki: 3,2 q\nQiymət: 90 AZN", "SILVER", null],
    ["Gümüş sırğa, üzəri 14K qızıl\nsuyuna çəkilib", "SILVER", null],
    ["Silver ring, 18K gold\nplated, cubic zirconia", "SILVER", null],
    ["Sterling silver necklace, plated with\n18K gold", "SILVER", null],
    ["Кольцо из серебра, покрытие\nзолото 585", "SILVER", null],
    ["Qolbaq qızıl\nsuyuna salınmış", null, null],
    ["Üzük qızıl\nrəngli, 20 AZN", null, null],
    ["Ring\nPlating 18K gold\nStainless steel", null, null],
    ["Ring\nPlating material: 18K gold\nMaterial: steel", null, null],
    ["Üzük\nÖrtük:\n18K qızıl\nMaterial:\npolad", null, null],
    ["Üzük\nÖrtük 18K qızıl\nMaterial: polad", null, null],
    ["Üzük\nÖrtük növü: 18K qızıl", null, null],
    ["Ring\nPlating - 18K gold", null, null],
    ["Gümüş üzük 925, 18K qızıl\nsuyuna salınmış", "SILVER", "5"],
    ["18K\nPlated in rhodium\nWhite gold ring", "GOLD", "3"],
    ["Ring\nMaterial: Gold\nFineness: 750\nFinish: matte gold", "GOLD", "3"],
    ["Ring\nMetal: Silver\nFineness: 925\nFinish: oxidised silver", "SILVER", "5"],
    ["Üzük\nMetal: qızıl\nƏyar: 585\nÖrtük: ağ qızıl", "GOLD", "2"],
    ["Üzük\nMetal:\nQızıl\nƏyar:\n585\nÇəki:\n2,8 q", "GOLD", "2"],
    ["Üzük\nMetal: qızıl\nRəngli daşlar\nƏyar: 585", "GOLD", "2"],
    ["Üzük\nMetal: gümüş\nÖrtük:\n18K qızıl\nƏyar: 925", "SILVER", "5"],
  ])("reads the metal of the piece: %s", (text, metal, fineness) => {
    expect(read(text)).toMatchObject({ metal, fineness });
  });

  it.each<[string, string | null, string | null]>([
    ["Üzük\nEndirim qiymətinə: 480 AZN\n600 AZN", "480", null],
    ["Üzük\nÇatdırılma pulsuz 100 AZN-dən", null, null],
    ["Üzük\nÇatdırılma var: 5 AZN", null, null],
    ["Qızıl üzük 585\n0,3 q\nbrilyant", null, null],
    ["Qızıl üzük 585\nDaş: sapfir, çəki: 3,2 q", null, "3.2"],
    ["Gold ring 14K\nStones: diamonds 0.3 ct; weight: 3.2 g", null, "3.2"],
    ["Золотое кольцо 585\nКамень: сапфир, вес изделия 3,2 г", null, "3.2"],
    ["Üzük 480 AZN rayonlara göndərilir", "480", null],
    ["Üzük 480 AZN bölgələrə çatdırılma pulsuz", "480", null],
    ["Çatdırılma pulsuz 100 AZN-dən yuxarı\nÜzük 480 AZN", "480", null],
    ["Üzük 480 AZN çatdırılma daxil", "480", null],
    ["Qızıl üzük 585\nDaşlar - 5 ədəd, 0,3 q", null, null],
    ["Üzük 120 AZN, 10 AZN rayonlar", "120", null],
    ["Üzük 120 AZN, 5 AZN rayonlara çatdırılma", "120", null],
    ["Daşlar: 5 ədəd çəki: 0,3 q\nQızıl üzük 585", null, null],
  ])("reads the piece's own price and weight: %s", (text, price, weight) => {
    expect(read(text)).toMatchObject({ price, weight });
  });
});

describe("lines that stay apart (#617)", () => {
  it.each<[string, string | null, string | null]>([
    ["Metal: gümüş\nKaplama: 18K qızıl\nƏyar: 925", "SILVER", "5"],
    ["Qızıl üzük\nQiymət\nƏyar\n750\n585", "GOLD", null],
    ["Metal: gümüş\nKaplama: rodium\nƏyar: 925", "SILVER", "5"],
    ["Metal: gümüş\nSuya davamlı\nƏyar: 925", "SILVER", "5"],
    ["Zərif üzük, 14K qızıl\nSuya və tərə davamlıdır", "GOLD", "2"],
    ["Metal: qızıl\nRəngli sirkonlar\nƏyar: 585", "GOLD", "2"],
    ["Metal: gold\nColored gemstones\nFineness: 585", "GOLD", "2"],
    ["Necklace, 14K gold\nLayered look", "GOLD", "2"],
    ["Metal: 14K gold\nOver 20 diamonds", "GOLD", "2"],
    ["Кольцо, родиевое покрытие\nЗолото 585", "GOLD", "2"],
    ["Кольцо с чёрным покрытием\nСеребро 925", "SILVER", "5"],
    ["Metal\nÖrtük\nGümüş 925\nRodium", "SILVER", "5"],
    ["Metal\nWeight\nFinish\nGold 585\n3.2 g\nPolished", "GOLD", "2"],
    ["Metal: gold\nTone: yellow\nFineness: 585", "GOLD", "2"],
    ["Metal: gümüş\nÖrtüklü: rodium\nƏyar: 925", "SILVER", "5"],
    ["Qızıl üzük 585, 14K qızıl\nÖrtülü qutuda", "GOLD", "2"],
    ["Золото 585\nПокрыто родием", "GOLD", "2"],
    ["Finish gold ring 14K", "GOLD", "2"],
    ["Silver ring with 18K gold\nplating, 90 AZN", "SILVER", null],
    ["Ring, plating 18K gold, stainless steel", null, null],
    ["Ring, plating 18K gold", null, null],
    ["Ring with PVD plating 18K gold", null, null],
    ["Ring\nPlating thickness: 18K gold 1 micron\nBrass", null, null],
    ["Кольцо\nВид покрытия: золото 585\nМатериал: сталь", null, null],
    ["Necklace, 18K gold\nlayered necklace, 40 AZN", null, null],
    ["Pendant, 18K gold\nover sterling silver", "SILVER", null],
  ])("reads the metal of the piece: %s", (text, metal, fineness) => {
    expect(read(text)).toMatchObject({ metal, fineness });
  });

  it("does not take the first metal of a table for the piece's when two are named", () => {
    expect(read("Metal\nÖrtük\nGümüş 925\nQızıl 18K").fineness).toBeNull();
  });

  it.each<[string, string | null, string | null]>([
    ["Üzük\nДоставка бесплатная от 100 манат", null, null],
    ["Ring\nShipping free from 100 AZN", null, null],
    ["Üzük\nEndirim qiymətimiz 480 AZN\n600 AZN", "480", null],
    ["Üzük\nÜnvan: Nəsimi rayonu 480 AZN", "480", null],
    ["Qızıl üzük 585\nDaş: sapfir, üzüyün çəkisi 3,2 q", null, "3.2"],
    ["Ring 480 AZN\nDelivery free over 100 AZN", "480", null],
    ["Üzük 480 AZN çatdırılma ilə", "480", null],
    ["Üzük 480 AZN\n100 AZN və yuxarı çatdırılma pulsuz", "480", null],
    ["Qızıl üzük 585\n3,2 q\nBrilyant", null, "3.2"],
    ["Gold ring\nStones: diamonds, weight 0.3 g\nWeight 3.2 g", null, "3.2"],
    ["Gold ring\nStones: diamonds, weight 0.3 g", null, null],
  ])("reads the piece's own price and weight: %s", (text, price, weight) => {
    expect(read(text)).toMatchObject({ price, weight });
  });
});

describe("gilded silver and steel, however the lines fall (#617)", () => {
  it.each([
    "Gümüş üzük, 18K qızıl\nörtüklüdür",
    "Gümüş üzük, 18K qızıl\nsuyuna salınmış Çəki: 3,2 q",
    "Silver ring, 18K gold\ncoated finish",
    "Silver ring, 18K gold\nvermeil",
    "Серебряное кольцо, гальваническое покрытие\nзолото 585",
    "Üzük, material: gümüş, örtük: 18K qızıl",
    "Metal\nÖrtük\nGümüş\nQızıl 18K",
    "Polad üzük, 18K qızıl\nkaplamalı",
  ])("never says gold: %s", (text) => {
    const { metal, fineness } = read(text);
    expect(metal).not.toBe("GOLD");
    expect(["2", "3"]).not.toContain(fineness);
  });

  it.each<[string, string | null, string | null]>([
    ["Gold ring\nSKU\nFineness\n750\n585", "GOLD", null],
    ["Металл\nПокрытие\nЗолото 585\nРодий", "GOLD", "2"],
    ["Metal: 14K qızıl\nÖrtüklü qutu", "GOLD", "2"],
    ["Qızıl və gümüş üzüklər mağazası\nQızıl üzük 585", "GOLD", "2"],
  ])("keeps what is said clearly: %s", (text, metal, fineness) => {
    expect(read(text)).toMatchObject({ metal, fineness });
  });

  it.each([
    ["Üzük\nEndirim qiymətimizlə 480 AZN\n600 AZN", "480"],
    ["Üzük\nEndirim qiymətində 480 AZN\nQiymət 600 AZN", "480"],
    ["Üzük\nEndirim qiymətiylə 480 AZN\nQiymət 600 AZN", "480"],
    ["Üzük\nEndirim sonrası 480 AZN\nQiymət 600 AZN", "480"],
    ["Endirimdən qiymət 480 AZN\nQiymət 600 AZN", "480"],
    ["Endirim qiymətdən 50 AZN, qiymət 500 AZN", "500"],
    ["Ring from 480 AZN, free delivery", "480"],
    ["Кольцо от 480 AZN, доставка бесплатно", "480"],
  ])("reads the price: %s", (text, price) => {
    expect(read(text).price).toBe(price);
  });
});

describe("the order of the metals decides (#617)", () => {
  it.each([
    "Gümüş üzük, 18K qızıl\nsuyunadır",
    "Gümüş üzük, 18K qızıl\ntəbəqəli",
    "Gümüş üzük, 18K qızıl\nilə üzlənib",
    "Silver ring gilded with 18K gold",
    "Silver ring, 18K gold finish",
    "Qolbaq, qızıl\nrəngli metal",
    "Qolbaq, qızıl\nrəngində",
    "Qolbaq qızıl\nkaplamadır",
    "Bracelet, gold\nfilled beads",
    "Кольцо цвета\nзолота",
    "Кольцо, цвет\nзолото",
    "Qızıl\nkaplama 925 gümüş üzük",
    "18K gold\nplating 925 silver ring",
    "Zərif qolbaq, qızıl\nsuyunadır",
  ])("does not say gold: %s", (text) => {
    expect(read(text).metal).not.toBe("GOLD");
  });

  it.each([
    ["Qızıl və gümüş zərgərlik\nAğ qızıl üzük 585\nRodium örtüklü", "2"],
    ["Ağ qızıl sırğa 585\nRodium örtüklü\nPolad qıfıl", "2"],
    ["18K white gold ring, rhodium plated\nSteel gift box", "3"],
    ["Qızıl üzük 585\nRəngli daşlar\nGümüş sırğa ilə dəst", "2"],
    ["Solid 14K gold ring, not plated, not silver", "2"],
    ["Qızıl üzük 585\nGümüş sırğa ilə dəst", "2"],
  ])("keeps genuine gold: %s", (text, fineness) => {
    expect(read(text)).toMatchObject({ metal: "GOLD", fineness });
  });
});

it.each([
  ["Üzük 585 qızıl 3,2 q ayda 45 azn", null],
  ["Üzük 585 qızıl 3,2 q ilkin ödəniş 100 azn", null],
  ["Üzük qızıl 585 3,2 q beh 50 azn", null],
  ["Кольцо золото 585 в месяц 45 манат", null],
  ["Qızıl üzük 585, qiymət 45 azn/ay", null],
  ["Qızıl üzük 585, Qiymət: 45 azn ayda", null],
  ["Qızıl üzük 585, Qiymət: 45 azn hər ay", null],
  ["Qızıl üzük 585, Qiymət: 45 azn aylıq", null],
  ["Qızıl üzük 585, Цена 45 манат/мес", null],
  ["Qızıl üzük 585, Price: 45 AZN/month", null],
  ["Qızıl üzük 585, Qiymət: 150 azn/q", null],
  ["Qızıl üzük 585, Qiymət: 450 AZN", "450"],
  ["Qızıl üzük 585, Qiymət 450 azn, 45 azn/ay", "450"],
  ["Qızıl üzük 585, zəmanət 12 ay 450 azn", "450"],
  ["Qızıl üzük 585, kredit var 450 azn", "450"],
  ["Qızıl üzük 585, kredit yoxdur 450 azn", "450"],
  ["Qızıl üzük 585, 450 azn / Ay formalı", "450"],
  ["Qızıl üzük 585, 45 azn/ay", null],
  ["Qızıl üzük 585, 45 azn / ay", null],
  ["Qızıl üzük 585 hər ay 45 azn", null],
  ["Qızıl üzük 585, kredit 45 azn", null],
  ["Qızıl üzük 585, 12 ay 45 azn", null],
  ["Qızıl üzük 585, ayına 45 azn", null],
  ["Кольцо золото 585, 45 манат/мес", null],
  ["Qızıl üzük 585, 450 azn, 45 azn/ay", "450"],
  ["Qızıl üzük 585, 450 azn kredit var", "450"],
  ["Qızıl üzük 585, kreditsiz 450 azn", "450"],
  ["Qızıl üzük 585, 12 ay zəmanət 450 azn", "450"],
  ["Gümüş ay sırğa 925 90 azn", "90"],
  ["Qızıl üzük 585, 450 azn, ayda 45 azn", "450"],
  ["Qızıl üzük 585, 450 azn hissə-hissə ödəniş var", "450"],
])("a part of the price is no price (#622): %s", (text, price) => {
  expect(readProductText(text, { categories, finenesses }).price ?? null).toBe(price);
});

describe("materials that are no metal (#640)", () => {
  it.each([
    ["Mirvari boyunbağı", "PEARL"],
    ["Süni mirvari boyunbağı", "FAUX_PEARL"],
    ["Imitation pearl necklace", "FAUX_PEARL"],
    ["Колье из искусственного жемчуга", "FAUX_PEARL"],
    ["Колье из жемчуга", "PEARL"],
    ["Dəri qolbaq", "LEATHER"],
    ["Süni dəri qolbaq", "FAUX_LEATHER"],
    ["Mother of pearl pendant", "MOTHER_OF_PEARL"],
    ["Əqiq təsbeh qolbaq", "AGATE"],
    ["Pələng gözü qolbaq", "TIGER_EYE"],
    ["Браслет из янтаря", "AMBER"],
    ["Bürünc üzük", "BRONZE"],
    ["Кулон из мельхиора", "CUPRONICKEL"],
    ["Çəhrayı qızıl suyuna salınmış sırğa", "ROSE_GOLD_PLATED"],
    ["Rose gold plated earrings", "ROSE_GOLD_PLATED"],
    ["Rodium örtüklü sırğa", "RHODIUM_PLATED"],
  ])("reads %j as %s", (text, material) => {
    expect(read(text)).toMatchObject({ metal: null, material });
  });

  it.each([
    "Mirvarili sırğa",
    "Sırğa, 585 əyar, mirvari",
    "Earrings with pearls",
    "Yalançı firuzə üzük",
    "Dəri və ağac qolbaq",
    "Üzük, dəri qutuda",
    "Həssas dəri üçün sırğa",
    "Firuzə rəngli sırğa",
    "Gümüş üzük, əqiq daşı",
  ])("leaves the material of %j to the seller", (text) => {
    expect(read(text).material).toBeNull();
  });
});
