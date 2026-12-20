import { describe, expect, it } from "vitest";
import type { ProductSummary } from "@/types/api";
import { goesWith, inOtherStores } from "./matching";

const CATEGORIES = [
  { id: 1, slug: "uzukler", parentId: null },
  { id: 2, slug: "sirgalar", parentId: null },
  { id: 3, slug: "zencirler", parentId: null },
  { id: 4, slug: "usaq-zergerliyi", parentId: null },
  { id: 11, slug: "nisan-uzukleri", parentId: 1 },
  { id: 41, slug: "usaq-sirgalari", parentId: 4 },
];

const piece = (id: number, categoryId: number, storeId: number, extra: object = {}) =>
  ({
    id,
    categoryId,
    store: { id: storeId },
    materialKind: "PRECIOUS",
    material: null,
    metal: "GOLD",
    fineness: 585,
    hasStones: false,
    priceFrom: { amount: "500.00", currency: "AZN" },
    ...extra,
  }) as unknown as ProductSummary;
const ids = (rows: ProductSummary[]) => rows.map((p) => p.id);
const ring = piece(1, 1, 1);
const cost = (amount: string) => ({ priceFrom: { amount, currency: "AZN" } });

describe("inOtherStores", () => {
  it("keeps the same kind and metal of other stores near the price, the closest first", () => {
    const all = [
      ring,
      piece(2, 1, 1),
      piece(3, 1, 2, cost("700.00")),
      piece(4, 1, 2, { metal: "SILVER" }),
      piece(5, 2, 2),
      piece(6, 1, 3, cost("510.00")),
      piece(7, 1, 3, cost("5000.00")),
    ];
    expect(ids(inOtherStores(ring, all, 8))).toEqual([6, 3]);
    expect(ids(inOtherStores(ring, all, 1))).toEqual([6]);
  });
});

describe("goesWith", () => {
  it("takes other kinds of other stores in the same metal, one of each kind first", () => {
    const all = [
      piece(2, 2, 2),
      piece(3, 2, 2),
      piece(4, 3, 2, { fineness: 750 }),
      piece(5, 11, 2),
      piece(6, 2, 1),
      piece(7, 3, 3, { metal: "SILVER" }),
    ];
    expect(ids(goesWith(ring, all, CATEGORIES, 4))).toEqual([2, 4, 3]);
  });

  it("leaves out what is out of stock", () => {
    const gone = { stockStatus: "OUT_OF_STOCK" };
    expect(goesWith(ring, [piece(2, 2, 2, gone)], CATEGORIES, 4)).toEqual([]);
    expect(inOtherStores(ring, [piece(3, 1, 2, gone)], 8)).toEqual([]);
  });

  it("does not offer children's pieces with an adult's ring", () => {
    expect(ids(goesWith(ring, [piece(2, 41, 2), piece(3, 2, 2)], CATEGORIES, 4))).toEqual([3]);
  });

  it("does not mix bijouterie materials", () => {
    const steel = piece(1, 1, 1, { materialKind: "FASHION", material: "STEEL", metal: null });
    const all = [
      piece(2, 2, 2, { materialKind: "FASHION", material: "STEEL", metal: null }),
      piece(3, 2, 2, { materialKind: "FASHION", material: "BRASS", metal: null }),
    ];
    expect(ids(goesWith(steel, all, CATEGORIES, 4))).toEqual([2]);
  });
});
