import { describe, expect, it } from "vitest";
import { activeFilters, audienceMatches, offeredMaterials, parseFilters, toQuery } from "./filters";
import { FASHION_MATERIALS, MATERIAL_GROUPS } from "@/types/merchant";

describe("materials (#640)", () => {
  it("has every material in exactly one group", () => {
    const grouped = MATERIAL_GROUPS.flatMap((g) => [...g.materials] as string[]);
    expect([...grouped].sort()).toEqual([...FASHION_MATERIALS].sort());
    // With gold, silver, platinum and palladium, and "other" on top.
    expect(new Set(grouped).size + 4).toBe(51);
  });

  it("reads known materials from the URL and drops the rest", () => {
    expect(parseFilters({ material: ["PEARL,SILK", "GOLD"] })).toEqual({
      material: ["PEARL", "SILK"],
    });
    expect(toQuery({ material: ["PEARL", "SILK"] })).toBe("?material=PEARL&material=SILK");
  });

  it("offers only materials with products, and one that is chosen already", () => {
    const counts = [
      { metal: "GOLD" as const, material: null, productCount: 3 },
      { metal: null, material: "GOLD_PLATED" as const, productCount: 1 },
    ];
    expect(offeredMaterials(counts, ["PEARL"])).toEqual([
      { group: "PLATED", materials: ["GOLD_PLATED"] },
      { group: "ORGANIC", materials: ["PEARL"] },
    ]);
  });
});

describe("parseFilters", () => {
  it("reads valid params, repeated and comma separated", () => {
    expect(
      parseFilters({
        category: "uzukler",
        store: ["ayzer-zerger", "lale-atelye"],
        metal: "GOLD",
        fineness: "585,750",
        minPrice: "100",
        maxPrice: "2500.50",
        verified: "true",
        shape: ["ROUND", "OVAL"],
        sort: "price_asc",
        page: "3",
      }),
    ).toEqual({
      category: "uzukler",
      store: ["ayzer-zerger", "lale-atelye"],
      metal: "GOLD",
      fineness: [585, 750],
      minPrice: "100",
      maxPrice: "2500.50",
      verified: true,
      shape: ["ROUND", "OVAL"],
      sort: "price_asc",
      page: 2,
    });
  });

  it("drops malformed values instead of failing", () => {
    expect(
      parseFilters({
        metal: "WOOD",
        fineness: "abc",
        minPrice: "1e9",
        maxWeight: "-3",
        category: "../etc",
        sort: "random",
        page: "0",
        color: "Z",
        verified: "yes",
      }),
    ).toEqual({});
  });

  it("reads the material kind (#128) and drops unknown kinds", () => {
    expect(parseFilters({ kind: "FASHION" }).kind).toBe("FASHION");
    expect(parseFilters({ kind: "PRECIOUS" }).kind).toBe("PRECIOUS");
    expect(parseFilters({ kind: "gold" }).kind).toBeUndefined();
    expect(activeFilters({ kind: "FASHION" })).toHaveLength(1);
  });

  it("reads the audience (#121); unisex pieces count for women and men, not kids", () => {
    expect(parseFilters({ audience: "MEN" }).audience).toBe("MEN");
    expect(parseFilters({ audience: "adults" }).audience).toBeUndefined();
    expect(audienceMatches("UNISEX", "WOMEN")).toBe(true);
    expect(audienceMatches("UNISEX", "MEN")).toBe(true);
    expect(audienceMatches("UNISEX", "KIDS")).toBe(false);
    expect(audienceMatches("MEN", "WOMEN")).toBe(false);
    expect(audienceMatches("KIDS", "KIDS")).toBe(true);
  });

  it("reads the hallmark photo filter (#106)", () => {
    expect(parseFilters({ hallmarkPhoto: "true" }).hallmarkPhoto).toBe(true);
    expect(parseFilters({ hallmarkPhoto: "no" }).hallmarkPhoto).toBeUndefined();
    expect(toQuery({ hallmarkPhoto: true })).toBe("?hallmarkPhoto=true");
  });

  it("keeps decimals as strings (no float)", () => {
    const f = parseFilters({ minCarat: "0.25" });
    expect(f.minCarat).toBe("0.25");
  });

  it.each([
    ["minPrice", "maxPrice"],
    ["minWeight", "maxWeight"],
    ["minCarat", "maxCarat"],
  ])("turns a reversed %s/%s range round: the API answers 400 to it (#542)", (min, max) => {
    expect(parseFilters({ [min]: "20", [max]: "5" })).toEqual({ [min]: "5", [max]: "20" });
    expect(parseFilters({ [min]: "9", [max]: "10,5" })).toEqual({ [min]: "9", [max]: "10.5" });
    expect(parseFilters({ [min]: "9" })).toEqual({ [min]: "9" });
  });

  it("never asks the API for more than it accepts (#542)", () => {
    expect(parseFilters({ page: "999999999" })).toEqual({ page: 10_000 });
    expect(parseFilters({ minWeight: "123456", minPrice: "1.234", fineness: "000" })).toEqual({});
    const store = Array.from({ length: 25 }, (_, i) => `store-${i}`);
    expect(parseFilters({ store }).store).toHaveLength(20);
  });
});

describe("toQuery", () => {
  it("round-trips through parseFilters", () => {
    const f = parseFilters({ store: ["a", "b"], metal: "SILVER", page: "2", inStock: "1" });
    const q = toQuery(f);
    expect(q).toBe("?store=a&store=b&metal=SILVER&inStock=true&page=2");
    expect(parseFilters(Object.fromEntries(groupParams(q)))).toEqual(f);
  });

  it("returns an empty string when nothing is set", () => {
    expect(toQuery({})).toBe("");
    expect(toQuery({ page: 0 })).toBe("");
  });
});

describe("activeFilters", () => {
  it("makes one chip per value and removes only that value", () => {
    const chips = activeFilters({ store: ["a", "b"], metal: "GOLD", sort: "newest", page: 2 });
    expect(chips.map((c) => `${c.key}:${c.value}`)).toEqual(["store:a", "store:b", "metal:GOLD"]);
    expect(toQuery(chips[0].without)).toBe("?store=b&metal=GOLD&sort=newest");
  });
});

function groupParams(q: string): [string, string[]][] {
  const map = new Map<string, string[]>();
  new URLSearchParams(q).forEach((v, k) => map.set(k, [...(map.get(k) ?? []), v]));
  return [...map];
}
