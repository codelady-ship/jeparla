import { describe, expect, it } from "vitest";
import { PRODUCTS, STORES } from "./fixtures";

// Fitted photos sit in /demo itself; /demo/models holds the AI model pictures (#318).
const fitted = (url: string) => /^\/demo\/[^/]+\.webp$/.test(url);

describe("demo photos fitted by the admin (#327)", () => {
  const earrings = PRODUCTS.filter(
    (p) => p.metal === "GOLD" && (p.categoryId === 4 || p.categoryId === 12),
  );

  it("shows the fitted photo first on every gold earrings product, in the stores that sell them", () => {
    for (const p of earrings) expect(p.images[0]?.url, p.slug).toBe("/demo/earrings-gold-6.webp");

    const stores = STORES.filter((s) =>
      PRODUCTS.some((p) => p.store.id === s.id && p.images.some((i) => fitted(i.url))),
    ).map((s) => s.slug);
    // Yeni Ulduz sells no gold earrings, so its products keep their .jpg photos.
    expect(stores).toEqual([
      "ayzer-zerger",
      "lale-atelye",
      "nergiz-gold",
      "xezer-inci",
      "semender-zerger",
    ]);
  });

  it("adds the fitted photo to the product's photos and never replaces them", () => {
    for (const p of earrings) {
      const rest = p.images.slice(1).map((i) => i.url);
      expect(rest.length, p.slug).toBeGreaterThanOrEqual(1);
      for (const url of rest) expect(url, p.slug).toMatch(/^\/demo\/earrings-gold-\d\.jpg$/);
    }
    // Every third product keeps its second shot as well: fitted + 2 photos.
    expect(earrings.some((p) => p.images.length === 3)).toBe(true);
  });

  it("puts a fitted photo only on gold earrings, never labelled as AI", () => {
    for (const p of PRODUCTS) {
      for (const img of p.images.filter((i) => fitted(i.url))) {
        expect(p.metal, p.slug).toBe("GOLD");
        expect([4, 12], p.slug).toContain(p.categoryId);
        expect(img.aiGenerated).toBe(false);
      }
    }
  });
});
