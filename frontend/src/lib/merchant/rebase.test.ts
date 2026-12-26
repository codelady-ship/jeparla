import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductInput } from "@/types/merchant";
import { EMPTY_INPUT, productDraft } from "./draft";

const img = (id: number) => ({ id: `img${id}`, url: `https://cdn/${id}.jpg`, name: "x" });
const rule = (maxPrice: string) => ({
  laborPerGram: "1.00",
  laborFixed: "0.00",
  stonePrice: "0.00",
  markupPercent: "15.00",
  minPrice: "",
  maxPrice,
});
const linked = (maxPrice: string, price = "100.00"): Partial<ProductInput> => ({
  metal: "GOLD",
  fineness: "3",
  pricingMode: "METAL_LINKED",
  pricing: rule(maxPrice),
  pricingBase: rule(maxPrice),
  variants: [
    {
      key: "v5",
      size: "S",
      weightGrams: "2.000",
      price,
      stockStatus: "IN_STOCK",
      rule: rule(maxPrice),
    },
  ],
});
const v1: ProductInput = {
  ...EMPTY_INPUT,
  name: "Old name",
  images: [img(1)],
  seenImages: [1],
  ...linked("240.00"),
};
const v2: ProductInput = {
  ...v1,
  name: "New name",
  images: [img(1), img(2)],
  seenImages: [1, 2],
};
const names = (d: { input: ProductInput }) => [d.input.name, d.input.images.map((i) => i.id)];
const edit = (key: string, patch: Partial<ProductInput>, initial = v1) => {
  const store = productDraft(key, initial);
  store.update((d) => ({ ...d, input: { ...d.input, ...patch } }));
  return store;
};
/** The same browser after a full page load: only localStorage is left. */
const reload = async (key: string, initial: ProductInput) => {
  vi.resetModules();
  return (await import("./draft")).productDraft(key, initial);
};

describe("product form opened again (#528)", () => {
  beforeEach(() => localStorage.clear());

  it("starts from the saved product after a save", () => {
    edit("7", { name: "New name" }).clear();
    expect(names(productDraft("7", v2).get())).toEqual(["New name", ["img1", "img2"]]);
  });

  it("starts from the newer product when nothing was changed in the form", () => {
    productDraft("8", v1).get();
    expect(productDraft("8", v2).get()).toMatchObject({ input: v2, savedAt: null });
  });

  it("keeps an unsaved edit when the product is the same", async () => {
    edit("9", { name: "My edit" });
    const d = (await reload("9", { ...v1, ...linked("240.00", "103.50") })).get();
    expect(d.input.name).toBe("My edit");
    expect(d.outdated).toBeFalsy();
    // The linked price moved with the metal: not a change of the product.
    expect(d.input.variants[0].price).toBe("103.50");
  });

  it("puts an unsaved edit on top of what changed meanwhile and says so", async () => {
    edit("10", { description: "My text" });
    const d = (await reload("10", { ...v2, ...linked("500.00") })).get();
    expect(names(d)).toEqual(["New name", ["img1", "img2"]]);
    expect(d.input).toMatchObject({
      description: "My text",
      pricing: { maxPrice: "500.00" },
      seenImages: [1, 2],
    });
    expect(d.outdated).toBe(true);
  });

  it("keeps the saved price rule when both changed it", async () => {
    edit("11", { pricing: rule("300") });
    const d = (await reload("11", { ...v1, ...linked("500.00") })).get();
    expect(d.input.pricing.maxPrice).toBe("500.00");
    expect(d.outdated).toBe(true);
  });

  it("keeps a new photo and follows photos added and deleted elsewhere", async () => {
    const photo = { id: "a", url: "data:image/jpeg;base64,YQ==", name: "a" };
    edit("12", { images: [photo, img(1)] });
    const d = (await reload("12", { ...v1, images: [img(3)], seenImages: [3] })).get();
    expect(d.input.images.map((i) => i.id)).toEqual(["a", "img3"]);
  });

  it("drops a draft from before the fix that says something else than the product", async () => {
    localStorage.setItem(
      "jeparla-product-draft:13",
      JSON.stringify({ input: v1, done: [1], savedAt: "2026-12-01T00:00:00Z" }),
    );
    const store = await reload("13", v2);
    expect(names(store.get())).toEqual(["New name", ["img1", "img2"]]);
    expect(store.get().outdated).toBe(true);
    expect(store.exists()).toBe(false);
  });

  it("forgets a draft whose changes are all saved, without a notice", async () => {
    edit("14", { name: "New name", images: [img(1), img(2)] });
    const store = await reload("14", v2);
    expect(store.get()).toMatchObject({ input: v2, savedAt: null });
    expect(store.get().outdated).toBeFalsy();
  });

  it("leaves the draft of a new product alone", async () => {
    edit("draft-3", { name: "Mine" });
    expect((await reload("draft-3", v2)).get().input.name).toBe("Mine");
  });
});
