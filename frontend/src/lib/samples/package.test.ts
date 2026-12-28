import { describe, expect, it } from "vitest";
import { parseCsv, readPackage } from "./package";

const STORES = `\uFEFFslug,name,instagram,whatsapp,address,city,kind,description_az,description_en,description_ru\r
bir,"Mağaza ""Bir""",bir.az,+994500000000,,Bakı,PRECIOUS,"Bir, iki
üç",,\r
iki,İki,iki.az,,,,PRECIOUS,,,\r
`;
const HEAD =
  "store_slug,no,name_az,category_slug,metal,fineness,price_azn,old_price_azn,images,ai_generated";

/** A file of a chosen folder. */
function file(path: string, body: string) {
  const f = new File([body], path.split("/").pop()!);
  Object.defineProperty(f, "webkitRelativePath", { value: `paket/${path}` });
  // jsdom files cannot be read as bytes or text.
  f.arrayBuffer = async () => new TextEncoder().encode(body).buffer as ArrayBuffer;
  f.text = async () => body;
  return f;
}

describe("sample package (#646)", () => {
  it("reads quoted commas, quotes and line breaks, and the byte order mark", () => {
    const [first, second] = parseCsv(STORES);
    expect(first).toMatchObject({
      slug: "bir",
      name: 'Mağaza "Bir"',
      address: "",
      description_az: "Bir, iki\nüç",
    });
    expect(second.slug).toBe("iki");
    expect(parseCsv("")).toEqual([]);
  });

  it("joins products and photos by hash, and leaves the old price out", async () => {
    const pack = await readPackage([
      file("stores.csv", STORES),
      file(
        "products.csv",
        `${HEAD}\nbir,01,Üzük,uzukler,,,120,150,images/bir/a.jpg|images/bir/b.jpg|images/bir/a.jpg,true|false\n`,
      ),
      file("images/bir/a.jpg", "a"),
      file("images/bir/b.jpg", "b"),
    ]);
    if ("error" in pack) throw new Error(pack.error);
    expect(pack.stores.map((s) => s.slug)).toEqual(["bir", "iki"]);
    const [product] = pack.stores[0].products;
    expect(product).toMatchObject({ ref: "01", metal: "", price: "120" });
    expect(JSON.stringify(pack.stores)).not.toContain("150");
    // A photo without a mark counts as made by AI.
    expect(product.images.map((i) => i.aiGenerated)).toEqual([true, false, true]);
    expect(product.images[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pack.photos.size).toBe(2);
  });

  it("keeps a store with a missing photo out and sends the rest", async () => {
    const pack = await readPackage([
      file("stores.csv", STORES),
      file("products.csv", `${HEAD}\nbir,01,Üzük,uzukler,,,,,images/bir/a.jpg,true\n`),
    ]);
    if ("error" in pack) throw new Error(pack.error);
    expect(pack.stores.map((s) => s.slug)).toEqual(["iki"]);
    expect(pack.broken[0].errors).toEqual([{ ref: "01", field: "images", code: "missing" }]);
  });

  it("names what is wrong with the folder", async () => {
    expect(await readPackage([file("stores.csv", STORES)])).toEqual({ error: "noFiles" });
    expect(
      await readPackage([file("stores.csv", STORES), file("products.csv", `${HEAD}\nuch,01\n`)]),
    ).toEqual({ error: "unknownStore" });
  });
});
