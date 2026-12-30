import { describe, expect, it } from "vitest";
import { TEST_OPTIONS as options } from "./test-options";
import { toDraftText } from "./product";
import {
  categoriesFor,
  cleanMessage,
  correction,
  EMPTY_VALUES,
  finenessSaid,
  isDone,
  isLater,
  isUnknown,
  looseNumbers,
  namesOtherKind,
  namesStone,
  readAnswer,
  readMessage,
  splitPieces,
  type ChatOptions,
} from "./understand";

const gold = { ...EMPTY_VALUES, kind: "PRECIOUS" as const, metal: "GOLD" as const };

describe("readMessage", () => {
  it("puts the owner's example in the right places", () => {
    expect(readMessage("Qızıl üzük 585, 3,2 q, 450 azn", options)).toEqual({
      name: "Qızıl üzük",
      metal: "GOLD",
      kind: "PRECIOUS",
      fineness: "2",
      weight: "3.2",
      price: "450",
    });
  });

  it("knows everyday spellings", () => {
    expect(readMessage("salam, gumus sirga eyyar 925 ceki 5 qram 120 man", options)).toMatchObject({
      metal: "SILVER",
      fineness: "5",
      weight: "5",
      price: "120",
      category: "sirgalar",
    });
    expect(readMessage("Золотая цепь 585, 7,5 г, 1200 манат", options)).toMatchObject({
      metal: "GOLD",
      fineness: "2",
      weight: "7.5",
      price: "1200",
      category: "zencirler",
    });
    expect(readMessage("Gold ring 14K, 3.2 g, 450 AZN, size 17", options)).toMatchObject({
      fineness: "2",
      weight: "3.2",
      price: "450",
      size: "17",
    });
  });

  it("reads words without commas", () => {
    expect(readMessage("qızıl üzük əyarı 585 çəkisi 3,2 qiyməti 450", options)).toMatchObject({
      name: "Qızıl üzük",
      fineness: "2",
      weight: "3.2",
      price: "450",
    });
    expect(readMessage("Qızıl üzük 585 3.2 450", options)).toEqual({
      name: "Qızıl üzük",
      metal: "GOLD",
      kind: "PRECIOUS",
      fineness: "2",
    });
    // The stone's weight is never the piece's.
    expect(readMessage("Qızıl üzük 585, brilyant çəkisi 0,3 q", options)).not.toHaveProperty(
      "weight",
    );
  });

  it("leaves out what is not clear", () => {
    expect(readMessage("Qızıl üzük 3-4 q, 400-500 azn", options)).not.toHaveProperty("weight");
    expect(readMessage("Qızıl üzük 3-4 q, 400-500 azn", options)).not.toHaveProperty("price");
    expect(readMessage("çox gözəldir", options)).toEqual({});
    expect(readMessage("yaxşı görünür deyilmi", options)).toEqual({});
  });

  it("never puts steel into a store of precious metals, nor gold into a bijouterie one", () => {
    expect(readMessage("Polad qolbaq 40 azn", options)).not.toHaveProperty("material");
    expect(namesOtherKind("Polad qolbaq 40 azn", options)).toBe("FASHION");
    const fashion: ChatOptions = { ...options, sellerKind: "FASHION" };
    expect(readMessage("Qızıl üzük 585 450 azn", fashion)).not.toHaveProperty("metal");
    expect(namesOtherKind("Qızıl üzük 585", fashion)).toBe("PRECIOUS");
    expect(readMessage("Paslanmayan polad qolbaq 40 azn", fashion)).toMatchObject({
      material: "STAINLESS_STEEL",
      kind: "FASHION",
    });
  });
});

describe("readAnswer", () => {
  it("takes a bare number only as the answer to its question", () => {
    expect(readAnswer("weight", "3,2", gold, options)).toEqual({ weight: "3.2" });
    expect(readAnswer("price", "1 250", gold, options)).toEqual({ price: "1250" });
    expect(readAnswer("price", "450 man", gold, options)).toMatchObject({ price: "450" });
    expect(readAnswer("weight", "3 ya 4", gold, options)).toBeNull();
    expect(readAnswer("price", "0", gold, options)).toBeNull();
    expect(readAnswer("price", "12,555", gold, options)).toBeNull();
  });

  it("knows the finenesses of the chosen metal only", () => {
    expect(readAnswer("fineness", "585", gold, options)).toEqual({ fineness: "2" });
    expect(readAnswer("fineness", "14k", gold, options)).toMatchObject({ fineness: "2" });
    expect(readAnswer("fineness", "18", gold, options)).toMatchObject({ fineness: "3" });
    expect(readAnswer("fineness", "925", gold, options)).toBeNull();
    expect(readAnswer("fineness", "600", gold, options)).toBeNull();
  });

  it("reads a category and a name", () => {
    expect(readAnswer("category", "nişan üzükləri", gold, options)).toMatchObject({
      category: "nisan-uzukleri",
    });
    expect(readAnswer("category", "bilmirəm nədir", gold, options)).toBeNull();
    expect(readAnswer("name", "Leyla", gold, options)).toEqual({ name: "Leyla" });
    expect(readAnswer("name", "050 123 45 67", gold, options)).toBeNull();
  });
});

describe("words of the chat", () => {
  it("sees the end, a doubt and a correction in three languages", () => {
    for (const w of ["Bitdi", "bitdi.", "done", "Готово"]) expect(isDone(w)).toBe(true);
    expect(isDone("bitdi mi bilmirəm")).toBe(false);
    for (const w of ["bilmirəm", "I don't know", "не знаю"]) expect(isUnknown(w)).toBe(true);
    expect(correction("yox, qiymət 480")).toEqual({ corrects: true, text: "qiymət 480" });
    expect(correction("нет, вес 3 г")).toEqual({ corrects: true, text: "вес 3 г" });
    expect(correction("noxud").corrects).toBe(false);
  });

  it("splits only lines that each describe a piece", () => {
    expect(splitPieces("Qızıl üzük 450 azn\nGümüş sırğa 90 azn", options)).toHaveLength(2);
    expect(splitPieces("Qızıl üzük\n585\n3,2 q\n450 azn", options)).toHaveLength(1);
  });

  it("offers loose numbers, and narrows the categories of a plain word", () => {
    expect(looseNumbers("3,2 və 450", {}, options)).toEqual(["3.2", "450"]);
    expect(categoriesFor("qızıl üzük", options).map((c) => c.value)).toEqual([
      "nisan-uzukleri",
      "toy-uzukleri",
      "diger-uzukler",
    ]);
    expect(categoriesFor("sırğa", options)).toHaveLength(options.categories.length);
  });

  it("cleans and cuts a message", () => {
    expect(cleanMessage("a\u0000b\u202e  c\r\n\n\nd")).toBe("a b c\nd");
    expect(cleanMessage("x".repeat(5000))).toHaveLength(1000);
  });
});

it("stays quick on hostile text of 4000 characters", () => {
  const hostile = [
    "1 ".repeat(2000),
    "9".repeat(4000),
    "a".repeat(4000),
    " ".repeat(4000) + "x",
    "üzük 3,2 q 450 azn ".repeat(210),
    "ad:".repeat(1333),
    "yox ".repeat(1000),
    "1,".repeat(2000),
    "(-".repeat(2000),
    "ölçü ".repeat(800),
    "\n;".repeat(2000),
    "<img src=x onerror=alert(1)>".repeat(140),
  ];
  const start = performance.now();
  for (const text of hostile) {
    readMessage(text, options);
    readAnswer("price", text, gold, options);
    readAnswer("name", text, gold, options);
    correction(text);
    splitPieces(text, options);
    looseNumbers(text, {}, options);
    isDone(text);
    cleanMessage(text);
  }
  // Generous for a busy machine; a backtracking pattern needs minutes here.
  expect(performance.now() - start).toBeLessThan(4000);
});

it("the text kept with a photo reads back as the same values", () => {
  for (const category of options.categories)
    for (const f of options.finenesses) {
      const values = {
        ...EMPTY_VALUES,
        kind: "PRECIOUS" as const,
        metal: f.metal,
        fineness: f.value,
        category: category.value,
        weight: "3.2",
        price: "1250.5",
        size: "17",
      };
      const text = toDraftText(values, options);
      expect(readMessage(text, options), text).toMatchObject({
        category: category.value,
        metal: f.metal,
        fineness: f.value,
        weight: "3.2",
        price: "1250.5",
        size: "17",
      });
    }
});

describe("what the store tests left over (#619)", () => {
  const mixed = { ...options, sellerKind: "MIXED" as const };

  it("steel is stainless only when the store says so, or when it was asked", () => {
    const read = readMessage("Polad qolbaq 40 azn", mixed);
    expect(read).toMatchObject({ kind: "FASHION", price: "40" });
    expect(read).not.toHaveProperty("material");
    expect(readMessage("Paslanmaz polad qolbaq", mixed).material).toBe("STAINLESS_STEEL");
    const values = { ...EMPTY_VALUES, kind: "FASHION" as const };
    expect(readAnswer("material", "polad", values, mixed)).toMatchObject({
      material: "STAINLESS_STEEL",
    });
  });

  it("a name typed without the Azerbaijani letters gets them", () => {
    expect(readMessage("Yasil dasli dest, 925, 40 azn", options).name).toBe("Yaşıl daşlı dəst");
    // Any such letter means that the store writes them: nothing is changed.
    expect(readMessage("Ad: Yasil daşlı dest", options).name).toBe("Yasil daşlı dest");
    expect(readMessage("Name: Heart ring", options).name).toBe("Heart ring");
  });

  it("a remark on the line of the price is kept for the buyer", () => {
    const read = readMessage("Gümüş sırğa 925, 40 azn, iki rəngi var", options);
    expect(read).toMatchObject({ price: "40", description: "İki rəngi var" });
  });

  it("every material reads back from the text kept with a photo", () => {
    for (const { value } of options.materials) {
      const values = { ...EMPTY_VALUES, kind: "FASHION" as const, material: value };
      for (const more of [{}, { price: "40" }]) {
        const text = toDraftText({ ...values, ...more }, mixed);
        expect(readMessage(text, mixed), text).toMatchObject({ kind: "FASHION", material: value });
      }
    }
  });
});

describe("what the store tests of #611 found", () => {
  it("two weights are asked about, never chosen from", () => {
    for (const text of [
      "Alyans cüt 585, 4.00 və 5.29 qr",
      "alyans cut 585 4.00 ve 5.29 qr",
      "qızıl alyans 585, 4,00/5,29 q",
      "qızıl alyans 585, 4 q + 5,29 q",
      "qızıl alyans 585, 4.00 5.29 qr",
      "qızıl alyans, çəkisi 4 və 5,29",
    ]) {
      expect(readMessage(text, options).weight, text).toBeUndefined();
      expect(readAnswer("weight", text, gold, options)?.weight, text).toBeUndefined();
    }
    for (const text of ["qızıl üzük 585, 3,2 q, 450 azn", "çəki 3,2 45 azn", "ölçü 17, 3,2 q"])
      expect(readMessage(text, options).weight, text).toBe("3.2");
  });

  it("reads the size before and after its word (#730)", () => {
    const size = (text: string) => readMessage(text, options).size;
    for (const text of [
      "Qızıl üzük 585, 3,2 q, 17 ölçü, 450 azn",
      "Qızıl üzük 585, 3,2 q, ölçü 17, 450 azn",
      "qızıl üzük 585 3,2 q 17 olcu 450 azn",
      "qızıl üzük, 17 ölçü 45 azn",
      "17 размер, золотое кольцо",
      "çəki 12 ölçü 17",
      "17 ölçü 3,2 q 450 azn",
      "17 ölçü, 3 qram",
      "ölçü 17, 45 azn",
    ])
      expect(size(text), text).toBe("17");
    // Its own number is in front: what follows is a price, carats or a count (#734).
    for (const text of [
      "Qızıl üzük 585, 3,2 q, 17 ölçü 1 250 azn",
      "Qızıl üzük 17 ölçü\n14 karat\n3,2 q\n450 azn",
      "Qızıl üzük 17 ölçü 14 karat",
      "Qızıl üzük 585, 17 ölçü\n2 ədəd",
      "Золотое кольцо 585, 3,2 г, 17 размера, 450 azn",
      "Qızıl üzük 585, 3,2 q, 17 ölçülü, 450 azn",
      "kod 12 ölçü 17 450 azn",
      "Üzük kod 12 ölçü 17 karat 14",
      "Üzük model 12 ölçü 17 ədəd 1, 450 azn",
      "Золотое кольцо 585, 17 размер 14 карат",
      "Золотое кольцо 585, 3,2 г, 17 размера 2 штуки 450 azn",
      "Qızıl üzük 585, 17 ölçü 2 dənə 450 azn",
      "Qızıl üzük 585, 17 ölçü 5 brilyant, 450 azn",
    ])
      expect(size(text), text).toBe("17");
    for (const [after, price] of [
      ["ölçü 12 500 azn", "12500"],
      ["ölçü 1 250,50 azn", "1250.50"],
      ["ölçülü 1 250 azn", "1250"],
    ])
      expect(readMessage(`Qızıl üzük 585, 3,2 q, 17 ${after}`, options)).toMatchObject({
        size: "17",
        price,
      });
    expect(readMessage("Qızıl üzük 585, 3,2 q, 17 ölçü 1 250 azn", options).price).toBe("1250");
    expect(size("16,5 ölçü")).toBe("16.5");
    expect(readMessage("Qızıl üzük 585, 3,2 q, 17 ölçü, 450 azn", options)).toMatchObject({
      name: "Qızıl üzük",
      weight: "3.2",
      price: "450",
      fineness: "2",
    });
    for (const text of [
      "3 ölçü var",
      "16, 17 ölçü",
      "ölçü 16, 17",
      "16 və 17 ölçü",
      "ölçü 45 azn",
      "ölçüsü 20 mm",
      "Çəki: 12\nÖlçü: 45 sm",
      "qiymət 95\nölçü 45 sm",
      "qiymət 95 ölçü 45 sm",
      "çəki 12\nölçü 16, 17",
      "Çəki 12\nÖlçü yoxdur",
      "çəki 12 ölçü yoxdur",
      "10 ölçüdə var",
      "95 ölçü 45 sm",
    ])
      expect(size(text), text).toBeUndefined();
  });

  it("the stone's carats do not take the weight away", () => {
    expect(readMessage("ceki 11.00 qas 0.30 karat", options).weight).toBe("11.00");
    expect(namesStone("qaş 0.30 karat")).toBe(true);
    expect(namesStone("qaşqa")).toBe(false);
  });

  it("reads a fineness as sellers write it", () => {
    for (const text of ["750di", "750", "18 ayar", "750lik", "möhürdə 750 yazılıb"])
      expect(readAnswer("fineness", text, gold, options)?.fineness, text).toBe(
        readAnswer("fineness", "750", gold, options)!.fineness,
      );
    for (const text of ["750 azn", "750 deyil", "585 və ya 750", "3,2"])
      expect(readAnswer("fineness", text, gold, options)?.fineness, text).toBeUndefined();
    expect(finenessSaid("alyans 585", "GOLD", options)).toBe("2");
    for (const text of ["alyans 585 azn", "model 585", "585 750", "alyans 925"])
      expect(finenessSaid(text, "GOLD", options), text).toBeNull();
  });

  it("knows a later answer", () => {
    for (const text of [
      "çəkib yazaram",
      "qiyməti sonra deyərəm",
      "sonra yazaram",
      "razılaşma yolu ilə",
      "keç",
    ])
      expect(isLater(text), text).toBe(true);
    expect(isLater("qiyməti 450")).toBe(false);
  });

  it("a set keeps all its pieces in the name", () => {
    expect(
      readMessage("Yaşıl daşlı dəst gümüş: kulon, sırğa, üzük. 75 azn", options),
    ).toMatchObject({
      name: "Yaşıl daşlı dəst gümüş: kulon, sırğa, üzük",
      price: "75",
      metal: "SILVER",
    });
    expect(readMessage("yaşıl dəst gümüş (kulon, sırğa) 75 azn", options).name).toBe(
      "Yaşıl dəst gümüş (kulon, sırğa)",
    );
  });

  it("steel next to beads is bijouterie, the material stays the seller's choice", () => {
    const mixed: ChatOptions = { ...options, sellerKind: "MIXED" };
    const read = readMessage("qirmizi muncuqlu salxim sirga polad 25 azn", mixed);
    expect(read.kind).toBe("FASHION");
    expect(read.material).toBeUndefined();
    expect(readMessage("gümüş üzük 925, polad qutuda, 25 azn", mixed).kind).toBe("PRECIOUS");
    expect(readMessage("üzük, polad qutuda, 25 azn", mixed).kind).toBeUndefined();
  });

  it("a word about the price is not a description", () => {
    expect(
      readMessage("Qızıl üzük 585, 3,2 q\nqiyməti WhatsApp-da", options).description,
    ).toBeUndefined();
  });
});

it("a number that may be a price or a count is no fineness or weight (#622)", () => {
  for (const text of [
    "sırğa 3,2 q, 750",
    "üzük 3,2 q 750-yə verirəm",
    "sırğa 3 q, 100 azn, 750 ədəd var",
    "üzük 750",
  ])
    expect(finenessSaid(text, "GOLD", options), text).toBeNull();
  expect(finenessSaid("alyans cüt 585", "GOLD", options)).toBe("2");
  expect(finenessSaid("alyans 585, 450 azn", "GOLD", options)).toBe("2");
  expect(readAnswer("weight", "585", gold, options)).toBeNull();
  expect(readAnswer("weight", "585 q", gold, options)?.weight).toBe("585");
});

describe("hostile text", () => {
  // Took more than 20 times as long before runs of other spaces were collapsed.
  it.each(["\u2003", "\u3000", "\t", " \u2003"])("a long run of %j is read at once", (space) => {
    const text = `çəkisi 4 və ${space.repeat(4000)}450 AZN`;
    const start = performance.now();
    readMessage(text, options);
    readAnswer("price", text, EMPTY_VALUES, options);
    expect(performance.now() - start).toBeLessThan(150);
    expect(readMessage(`qızıl üzük 585,${space.repeat(50)}3,2 q`, options).weight).toBe("3.2");
  });
});

describe("materials that are no metal (#640)", () => {
  const fashion: ChatOptions = { ...options, sellerKind: "FASHION" };
  const mixed: ChatOptions = { ...options, sellerKind: "MIXED" };

  it("fills a pearl in for a bijouterie store only: elsewhere it may be set in gold", () => {
    expect(readMessage("Mirvari sırğa 40 azn", fashion)).toMatchObject({
      material: "PEARL",
      kind: "FASHION",
    });
    expect(readMessage("Mirvari sırğa 40 azn", mixed).kind).toBeUndefined();
    expect(namesOtherKind("Mirvari sırğa 400 azn", { ...options, sellerKind: "PRECIOUS" })).toBe(
      null,
    );
  });

  it.each([
    ["mirvari", "PEARL"],
    ["süni mirvari", "FAUX_PEARL"],
    ["жемчуг", "PEARL"],
    ["pearl", "PEARL"],
    ["qızıl suyu", "GOLD_PLATED"],
    ["çəhrayı qızıl suyu", "ROSE_GOLD_PLATED"],
    ["mina", "ENAMEL"],
  ])("takes %j as the answer %s", (text, material) => {
    expect(readAnswer("material", text, EMPTY_VALUES, mixed)).toMatchObject({
      material,
      kind: "FASHION",
    });
  });

  it("does not take gold for a material", () => {
    expect(readAnswer("material", "qızıl", EMPTY_VALUES, fashion)?.material).toBeUndefined();
  });
});
