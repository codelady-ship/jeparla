import { describe, expect, it } from "vitest";
import {
  addDays,
  campaignBody,
  daysBetween,
  decimalInput,
  previewParts,
  ruleBody,
  type DiscountForm,
} from "./smart-pricing";

const products = (count: number, variantCount: number) =>
  Array.from({ length: count }, (_, i) => ({ id: i + 1, variantCount }));

describe("previewParts (#386)", () => {
  it("splits 25 products with 5 sizes over 90 days, and loses none", () => {
    const parts = previewParts(products(25, 5), 90);
    expect(parts).toHaveLength(2);
    expect(parts.flat()).toEqual(products(25, 5).map((p) => p.id));
    for (const part of parts) expect(part.length * 5 * 90).toBeLessThanOrEqual(10_000);
  });

  it("keeps the largest campaign under the limit of previews a minute", () => {
    const parts = previewParts(products(100, 10), 90);
    for (const part of parts) expect(part.length * 10 * 90).toBeLessThanOrEqual(10_000);
    expect(parts.length).toBeLessThanOrEqual(30);
  });

  it("asks once for an ordinary campaign", () => {
    expect(previewParts(products(100, 1), 90)).toHaveLength(1);
    expect(previewParts([], 10)).toEqual([]);
  });
});

describe("days", () => {
  it("counts both ends and crosses months", () => {
    expect(daysBetween("2026-12-15", "2026-12-15")).toBe(1);
    expect(daysBetween("2026-12-15", "2027-01-03")).toBe(20);
    expect(addDays("2026-12-25", 9)).toBe("2027-01-03");
    expect(daysBetween("", "2026-12-15")).toBeNaN();
  });
});

describe("decimalInput", () => {
  it("takes a comma and at most 2 decimals", () => {
    expect(decimalInput(" 12,5 ")).toBe("12.5");
    expect(decimalInput("12.345")).toBeNull();
    expect(decimalInput("-1")).toBeNull();
    expect(decimalInput("")).toBeNull();
  });
});

describe("ruleBody", () => {
  const form = { markup: "", minBelow: "", maxAbove: "", linkFixed: false };

  it("needs products and one value; empty fields are left out", () => {
    expect(ruleBody([], { ...form, markup: "20" })).toMatchObject({
      errors: { form: "noProducts" },
    });
    expect(ruleBody([1], form)).toMatchObject({ errors: { form: "ruleEmpty" } });
    expect(ruleBody([1], { ...form, markup: "x" })).toMatchObject({
      errors: { markup: "numberInvalid" },
    });
    expect(ruleBody([1], { ...form, markup: "0", maxAbove: "30" })).toEqual({
      ok: true,
      body: {
        ids: [1],
        markupPercent: "0",
        minBelowPercent: undefined,
        maxAbovePercent: "30",
        linkFixed: false,
      },
    });
  });
});

describe("campaignBody", () => {
  const form: DiscountForm = {
    name: " Gündəlik ",
    kind: "DAILY_DECREASE",
    discountType: "PERCENT",
    discountValue: "0,5",
    floorType: "METAL_PERCENT",
    floorValue: "0",
    startsOn: "2026-12-15",
    endsOn: "2026-12-24",
  };

  it("sends decimals as the backend reads them", () => {
    expect(campaignBody([3], form)).toMatchObject({
      ok: true,
      body: { name: "Gündəlik", discountValue: "0.5", floorValue: "0", productIds: [3] },
    });
  });

  it("names the wrong field", () => {
    expect(campaignBody([3], { ...form, floorType: "FIXED" })).toMatchObject({
      errors: { floorValue: "numberInvalid" },
    });
    expect(campaignBody([3], { ...form, endsOn: "2026-12-14" })).toMatchObject({
      errors: { endsOn: "endBeforeStart" },
    });
    expect(campaignBody([], { ...form, discountValue: "0" })).toMatchObject({
      errors: { form: "noProducts", discountValue: "numberInvalid" },
    });
  });
});
