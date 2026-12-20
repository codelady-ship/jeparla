import { describe, expect, it } from "vitest";
import type { ProductSummary } from "@/types/api";
import { forYou, signalIds, type Signals } from "./for-you";

const piece = (id: number, categoryId: number, name = "x", extra: object = {}) =>
  ({
    id,
    categoryId,
    name: { az: name, en: name, ru: name },
    materialKind: "PRECIOUS",
    material: null,
    metal: "GOLD",
    hasStones: false,
    priceFrom: { amount: "500.00", currency: "AZN" },
    ...extra,
  }) as unknown as ProductSummary;
const none: Signals = { viewed: [], favorites: [], cart: [], searches: [] };
const ids = (rows: ProductSummary[]) => rows.map((p) => p.id);

describe("forYou", () => {
  it("shows nothing without a signal", () => {
    expect(forYou(none, [], [piece(2, 1)], 8)).toEqual([]);
  });

  it("puts pieces like the known ones first and leaves the known ones out", () => {
    const ring = piece(1, 1);
    const all = [piece(2, 2, "x", { metal: "SILVER" }), ring, piece(3, 1), piece(4, 2)];
    expect(ids(forYou({ ...none, cart: [1] }, [ring], all, 8))).toEqual([3, 4, 2]);
  });

  it("keeps at most half of one category", () => {
    const ring = piece(1, 1);
    const all = [2, 3, 4, 5, 6].map((id) => piece(id, 1)).concat(piece(7, 2), piece(8, 3));
    expect(ids(forYou({ ...none, viewed: [1] }, [ring], all, 4))).toEqual([2, 3, 7, 8]);
  });

  it("counts subcategories of one main category as one kind", () => {
    // 11 engagement and 12 wedding rings are rings (1); 21 chains, 22 pendants are necklaces (2).
    const kinds = { 11: 1, 12: 1, 21: 2, 22: 2, 3: 3 };
    const known = [piece(1, 11), piece(2, 12)];
    const all = [11, 12, 11, 12, 11, 12, 21, 22, 21, 22, 21, 3, 3].map((c, i) => piece(i + 10, c));
    const got = forYou({ ...none, viewed: [1, 2] }, known, all, 8, kinds);
    const of = (kind: number) => got.filter((p) => kinds[p.categoryId as 3] === kind).length;
    expect([got.length, of(1), of(2)]).toEqual([8, 4, 4]);
  });

  it("does not suggest what is out of stock", () => {
    const all = [piece(2, 1, "x", { stockStatus: "OUT_OF_STOCK" }), piece(3, 1)];
    expect(ids(forYou({ ...none, viewed: [1] }, [piece(1, 1)], all, 8))).toEqual([3]);
  });

  it("uses searches without any known piece", () => {
    const all = [piece(2, 1, "Boyunbağı"), piece(3, 1, "Qızıl üzük")];
    expect(ids(forYou({ ...none, searches: ["üzük"] }, [], all, 8))).toEqual([3]);
  });
});

describe("signalIds", () => {
  it("keeps the newest favorite and what was just opened", () => {
    const favorites = Array.from({ length: 30 }, (_, i) => i + 1);
    const got = signalIds({ viewed: [99, 98], favorites, cart: [], searches: [] });
    expect(got).toHaveLength(24);
    expect(got).toEqual(expect.arrayContaining([30, 99, 98]));
  });

  it("takes each id once, the cart first", () => {
    expect(signalIds({ viewed: [1, 2], favorites: [2, 3], cart: [4], searches: [] })).toEqual([
      4, 3, 2, 1,
    ]);
  });
});
