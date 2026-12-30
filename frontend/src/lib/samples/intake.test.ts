import { describe, expect, it } from "vitest";
import { TEST_OPTIONS } from "@/lib/merchant/chat/test-options";
import { readCatalog, type PdfPhoto } from "./catalog-pdf";
import { NO_CELLS, NO_FACTS, storeFacts } from "./facts";
import { readFolder, spotOf, storeFolders } from "./folder";
import { mergeStore, sourced, undoParts } from "./intake";
import type { PackageProduct, PackageStore } from "./package";
import { withoutPlace } from "./photo-file";

const options = { ...TEST_OPTIONS, sellerKind: "MIXED" as const };

function file(path: string, body = path) {
  const f = new File([body], path.split("/").pop()!);
  Object.defineProperty(f, "webkitRelativePath", { value: path.includes("/") ? path : "" });
  // jsdom files cannot be read as text.
  f.text = async () => body;
  return f;
}

/** A photo is known by its own path here, a small one by its name. */
const readers = {
  photo: async (f: File) => (f.name.includes("kicik") ? ("small" as const) : f.name),
  video: async (f: File) => f.name,
  sheet: async () => [
    ["№", "Ad", "Qiymət"],
    ["1", "Qızıl üzük", "365"],
  ],
};
const read = (name: string, ...files: File[]) => readFolder({ name, files }, options, readers);

describe("a store's folder (#646)", () => {
  it("puts photos, clip and values of a piece together by its number", async () => {
    const { facts, products, notes } = await read(
      "uydurma-zergerlik",
      file("u/01-original.jpg"),
      file("u/01-studio-AI.jpg"),
      file("u/01-model-AI.jpg"),
      file("u/01-video.mp4"),
      file("u/02.jpg"),
      file("u/03-kicik.jpg"),
      file(
        "u/products.csv",
        "no;ad;metal;əyar;çəki;qiymət\n1;Qızıl üzük;Qızıl;585;3,20 q;365 AZN\n4;Sırğa;;;;\n",
      ),
      file("u/melumat.txt", "WhatsApp: 050 000 00 11\n@uydurma.zergerlik\nBakı, Nizami küç. 1"),
    );
    expect(facts).toMatchObject({
      name: "Uydurma Zergerlik",
      instagram: "@uydurma.zergerlik",
      whatsapp: "+994500000011",
      city: "Bakı",
    });
    expect(products).toHaveLength(2);
    expect(products[0]).toMatchObject({
      ref: "01",
      nameAz: "Qızıl üzük",
      metal: "GOLD",
      fineness: "585",
      weightGrams: "3.2",
      price: "365",
      images: [
        { sha256: "01-model-AI.jpg", aiGenerated: true },
        { sha256: "01-studio-AI.jpg", aiGenerated: true },
        { sha256: "01-original.jpg", aiGenerated: false },
      ],
      video: { sha256: "01-video.mp4", aiGenerated: true },
    });
    // Nothing is said about the second piece, so nothing is claimed.
    expect(products[1]).toMatchObject({ ...NO_CELLS, ref: "02" });
    expect(notes).toEqual([
      { code: "smallPhoto", what: "03-kicik.jpg" },
      { code: "noPhoto", what: "Sırğa" },
    ]);
  });

  it("leaves a value it cannot read empty and says so", async () => {
    const { products, notes } = await read(
      "u",
      file("u/1.jpg"),
      file("u/p.csv", "no,ad,metal,əyar,çəki,qiymət\n1,Üzük,Qızıl,600,təxminən 3,razılaşma\n"),
    );
    expect(products[0]).toMatchObject({ metal: "GOLD", fineness: "", weightGrams: "", price: "" });
    expect(notes.map((n) => n.code)).toEqual(["badValue", "badValue", "badValue"]);
  });

  it("reads an Excel table", async () => {
    const { products } = await read("u", file("u/1.jpg"), file("u/list.xlsx"));
    expect(products[0]).toMatchObject({ nameAz: "Qızıl üzük", price: "365", metal: "" });
  });

  it("makes a piece of every photo of a phone, also of those with one name", async () => {
    const { products } = await read("", file("IMG_2041.jpg"), file("image.jpg"), file("image.jpg"));
    expect(products).toHaveLength(3);
    expect(products.every((p) => p.ref === "")).toBe(true);
  });

  it("does not take a fineness in a file name for a number", () => {
    expect(spotOf("585 uzuk.jpg").numbered).toBe(false);
    expect(spotOf("12 uzuk.jpg")).toMatchObject({ key: "12", numbered: true, ai: false });
    expect(spotOf("u/ai/12.jpg").ai).toBe(true);
  });

  it("tells several stores from the folders of one", () => {
    const names = (...paths: string[]) =>
      storeFolders(paths.map((p) => file(p))).map((s) => s.name);
    expect(names("all/bir/1.jpg", "all/iki/1.jpg", "all/iki/_old/2.jpg")).toEqual(["bir", "iki"]);
    expect(names("bir/images/1.jpg", "bir/video/1.mp4", "bir/kataloq.pdf")).toEqual(["bir"]);
    expect(names("a.pdf", "b.pdf")).toHaveLength(2);
    expect(names("bir/notes.docx")).toEqual([]);
  });
});

describe("store facts (#646)", () => {
  it("leaves open what the text says in two ways", () => {
    expect(storeFacts("050 000 00 11\n050 000 00 22")).toEqual(NO_FACTS);
    expect(storeFacts("050 000 00 11\nWhatsApp 050 000 00 22").whatsapp).toBe("+994500000022");
  });
});

describe("a catalog PDF (#646)", () => {
  const photo = (sha256: string, more: Partial<PdfPhoto> = {}): PdfPhoto => ({
    key: `samples/pdf/photos/${sha256}.jpg`,
    sha256,
    width: 700,
    height: 700,
    label: "",
    caption: "",
    ...more,
  });

  it("gives every photo of a shared page its own caption", () => {
    const { facts, products, notes } = readCatalog(
      {
        title: null,
        pages: [
          { number: 1, text: "Uydurma Jewels\n@uydurma.jewels", photos: [photo("cover")] },
          {
            number: 2,
            text: "01 Qızıl üzük\n365 AZN\n02 Gümüş üzük\n80 AZN",
            photos: [
              photo("a", { caption: "01 Qızıl üzük\n365 AZN", label: "AI" }),
              photo("b", { caption: "02 Gümüş üzük\n80 AZN" }),
            ],
          },
        ],
      },
      options,
    );
    expect(facts).toMatchObject({ name: "Uydurma Jewels", instagram: "@uydurma.jewels" });
    expect(products.map((p) => [p.ref, p.metal, p.price, p.images[0].aiGenerated])).toEqual([
      ["01", "GOLD", "365", true],
      ["02", "SILVER", "80", false],
    ]);
    expect(notes).toEqual([{ code: "unplaced", what: "1" }]);
  });

  it("leaves the values out when it is not clear whose they are", () => {
    const { products, notes } = readCatalog(
      {
        title: null,
        pages: [
          {
            number: 1,
            text: "01 Qızıl üzük\n365 AZN\n02 Gümüş üzük\n80 AZN",
            photos: [photo("a"), photo("b")],
          },
        ],
      },
      options,
    );
    expect(products.map((p) => p.price + p.metal)).toEqual(["", ""]);
    expect(notes).toEqual([{ code: "unclearPage", what: "1" }]);
  });
});

describe("mergeStore (#646)", () => {
  const facts = { ...NO_FACTS, name: "Uydurma", whatsapp: "+994500000011" };
  const piece = (ref: string, sha256: string, more = {}) => ({
    ...NO_CELLS,
    ref,
    images: [{ sha256, aiGenerated: false }],
    video: null,
    ...more,
  });

  it("makes no doubles of the same files, and keeps what the page knows", () => {
    const files = { facts, products: [piece("", "a"), piece("", "b")] };
    const first = mergeStore(files, "uydurma", null).store;
    expect(first.products.map((p) => p.ref)).toEqual(["01", "02"]);
    const known = {
      ...first,
      city: "Bakı",
      products: first.products.map((p) => ({ ...p, price: "120" })),
    };
    const again = mergeStore(files, "uydurma", known).store;
    expect(again).toEqual(known);
  });

  it("gives another piece with a used number a number of its own", () => {
    const before = mergeStore(
      { facts, products: [piece("01", "a", { nameAz: "Üzük" })] },
      "u",
      null,
    ).store;
    const { store } = mergeStore(
      { facts, products: [piece("01", "b", { nameAz: "Sırğa" })] },
      "u",
      before,
    );
    expect(store.products.map((p) => [p.ref, p.nameAz])).toEqual([["02", "Sırğa"]]);
  });

  it("takes at most 60 pieces", () => {
    const products = Array.from({ length: 62 }, (_, i) => piece("", `p${i}`));
    const { store, tooMany } = mergeStore({ facts, products }, "u", null);
    expect([store.products.length, tooMany]).toEqual([60, 2]);
  });
});

describe("withoutPlace (#646)", () => {
  it("drops the Exif block of a JPEG, keeps the rest and how it is turned", () => {
    // prettier-ignore
    const exif = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8,
      0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
    const gps = [0xff, 0xe1, 0, 8, 1, 2, 3, 4, 5, 6];
    const rest = [0xff, 0xda, 9, 9, 0xff, 0xd9];
    const out = withoutPlace(Uint8Array.of(0xff, 0xd8, ...exif, ...gps, ...rest));
    expect(out.flatMap((p) => [...p])).toEqual([0xff, 0xd8, ...exif, ...rest]);
  });
});

describe("prices and sources of an import (#683, #685)", () => {
  const priceOf = async (price: string) => {
    const found = await read(
      "gul",
      file("g/01.jpg"),
      file("g/products.csv", `no;ad;qiymət;çəki\n1;Üzük;${price};3,125 q\n`),
    );
    return { ...found.products[0], notes: found.notes.map((n) => n.code) };
  };

  it.each(["1.250", "1,250", "1.200 AZN", "1.255"])(
    "does not guess what %j means",
    async (price) => {
      expect(await priceOf(price)).toMatchObject({
        price: "",
        weightGrams: "3.125",
        notes: ["badValue"],
      });
    },
  );

  it.each([
    ["1250", "1250"],
    ["1 250", "1250"],
    ["365,00", "365"],
    ["365.5", "365.5"],
  ])("reads %j", async (price, value) => {
    expect(await priceOf(price)).toMatchObject({ price: value, notes: [] });
  });

  const piece = (change: Partial<PackageProduct>) =>
    ({
      ...NO_CELLS,
      ref: "01",
      nameAz: "Üzük",
      price: "500",
      postUrl: "https://www.instagram.com/p/a/",
      postDate: "2026-03-01",
      images: [{ sha256: "a", aiGenerated: false }],
      video: null,
      ...change,
    }) as PackageProduct;
  const page = (products: PackageProduct[], waiting: string[] = []) =>
    ({ slug: "gul", name: "Gül", products, waiting }) as unknown as PackageStore;

  it("keeps the post as the source of its own price only", () => {
    const after = (price: string) =>
      mergeStore(
        {
          facts: NO_FACTS,
          products: [
            { ...NO_CELLS, ref: "01", images: piece({}).images, video: null, price } as never,
          ],
        },
        "gul",
        page([piece({})]),
      ).store.products[0];
    expect(after("650")).toMatchObject({ price: "650", postUrl: "", postDate: "" });
    for (const price of ["", "500"])
      expect(after(price)).toMatchObject({ price: "500", postDate: "2026-03-01" });

    expect(sourced(piece({ price: "650" }), page([piece({})]))).toMatchObject({ postDate: "" });
    expect(sourced(piece({ nameAz: "Yeni" }), page([piece({})])).postDate).toBe("2026-03-01");
  });

  it("shows a waiting product with its new photos only (#738)", () => {
    const read = (sha256: string) => ({
      facts: NO_FACTS,
      products: [
        {
          ...NO_CELLS,
          ref: "01",
          nameAz: "Üzük",
          images: [{ sha256, aiGenerated: false }],
        } as never,
      ],
    });
    const images = (waiting: string[]) =>
      mergeStore(
        read("y"),
        "gul",
        page([piece({ nameAz: "Üzük" })], waiting),
      ).store.products[0].images.map((i) => i.sha256);
    expect(images(["01"])).toEqual(["y"]);
    expect(images([])).toEqual(["a", "y"]);
  });

  it("puts back all products of a large page and leaves a waiting one hidden (#686)", () => {
    const many = Array.from({ length: 61 }, (_, i) => piece({ ref: String(i + 1) }));
    const parts = undoParts(page(many, ["2", "3"]), page([piece({ ref: "3" })]));
    expect(parts.map((p) => p.products.length)).toEqual([60, 0]);
    const sent = parts.flatMap((p) => p.products.map((x) => x.ref));
    expect(sent).not.toContain("2");
    expect(sent).toContain("3");
    // Hidden again after it was put back.
    expect(parts.at(-1)!.waiting).toEqual(["2", "3"]);
    const bare = piece({ ref: "4", images: [], price: "90" });
    const undone = undoParts(page([bare], ["4"]), page([piece({ ref: "4", images: [] })]));
    expect(undone.map((p) => [p.products, p.waiting])).toEqual([
      [[], []],
      [[bare], ["4"]],
    ]);
    expect(undoParts(page(many), page([])).map((p) => p.products.length)).toEqual([60, 1]);
  });
});

describe("photos in numbered folders (#684)", () => {
  it("belong to the folder's product", async () => {
    const { products } = await read(
      "gul",
      ...["01/1.jpg", "01/2.jpg", "02/1.jpg", "02/2.jpg"].map((p) => file(`gul/${p}`)),
    );
    expect(products.map((p) => [p.ref, p.images.length])).toEqual([
      ["01", 2],
      ["02", 2],
    ]);
  });

  it.each([
    ["gul/1.jpg", "01"],
    ["gul/images/2.jpg", "02"],
    ["gul/01-model.jpg", "01"],
    ["gul/585/3.jpg", "03"],
    ["gul/02/1.txt", "02"],
    // A folder of a kind inside the product's own (#702).
    ["gul/01/foto/1.jpg", "01"],
    ["gul/02/foto/1.jpg", "02"],
    ["gul/02/foto/2.jpg", "02"],
    ["gul/02/ai/model/1.jpg", "02"],
    ["gul/585/1.jpg", "01"],
    ["12/foto/3.jpg", "03"],
  ])("%s is of %s", (path, key) => {
    expect(spotOf(path)).toMatchObject({ key, numbered: true });
  });
});
