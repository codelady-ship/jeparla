import { describe, expect, it } from "vitest";
import type { ProductInput } from "@/types/merchant";
import { toProductInput, toProductRequest, type BackendProduct } from "./backend";
import { EMPTY_INPUT } from "./draft";
import { applyQuick, quickFromInput } from "./quick-edit";
import { metalStep, pathErrors, productInput, stonesStep } from "./schemas";
import { mixedFields, variantRule, withoutVariant } from "./variant-rules";

const rule = (minPrice: string, maxPrice: string) => ({
  laborPerGram: "10.00",
  laborFixed: "0.00",
  stonePrice: "0.00",
  markupPercent: "15.00",
  minPrice,
  maxPrice,
});
const variant = (id: number, size: string, weightGrams: string, r: ReturnType<typeof rule>) => ({
  id,
  sku: `JP${id}`,
  finenessId: 3,
  weightGrams,
  size,
  price: { amount: "200.00", currency: "AZN" as const },
  pricingMode: "METAL_LINKED" as const,
  rule: r,
  stockStatus: "IN_STOCK" as const,
});

/** Two sizes after a bulk rule: each has its own limits (MerchantPricingService). */
const product = {
  id: 7,
  slug: "ring",
  status: "APPROVED",
  reviewNote: null,
  materialKind: "PRECIOUS",
  categoryId: 1,
  name: { az: "Üzük", en: null, ru: null },
  description: null,
  metal: "GOLD",
  images: [{ id: 1, url: "https://cdn/1.jpg", sortOrder: 0 }],
  variants: [
    variant(11, "S", "2.000", rule("160.00", "240.00")),
    variant(12, "L", "10.000", rule("800.00", "1200.00")),
  ],
  stones: [],
} satisfies BackendProduct as BackendProduct;

/** Form to request, through the schema of the save route. */
const save = (input: ProductInput, stored: BackendProduct = product) =>
  toProductRequest(productInput.parse({ ...input, category: "rings" }) as ProductInput, [], stored)
    .variants;
const limits = (variants: ReturnType<typeof save>) =>
  variants.map((v) => [v.rule?.minPrice, v.rule?.maxPrice]);

describe("pricing of each size (#530)", () => {
  it("keeps the rule of every size when only the text changes", () => {
    const sent = save({ ...toProductInput(product, []), description: "New" });
    expect(sent.map((v) => v.rule)).toEqual(product.variants.map((v) => v.rule));
  });

  it("writes a changed field to every size and leaves the others", () => {
    const input = toProductInput(product, []);
    const sent = save({ ...input, pricing: { ...input.pricing, markupPercent: "20" } });
    expect(sent.map((v) => v.rule?.markupPercent)).toEqual(["20", "20"]);
    expect(limits(sent)).toEqual([
      ["160.00", "240.00"],
      ["800.00", "1200.00"],
    ]);
  });

  it("does not count a value typed and taken back as a change", () => {
    const input = toProductInput(product, []);
    const sent = save({ ...input, pricing: { ...input.pricing, maxPrice: "240,0" } });
    expect(limits(sent)[1]).toEqual(["800.00", "1200.00"]);
  });

  it("keeps the limits set on the pricing page while the form was open", () => {
    const input = toProductInput(product, []);
    const stored = {
      ...product,
      variants: [product.variants[0], { ...product.variants[1], rule: rule("900.00", "1300.00") }],
    };
    expect(limits(save(input, stored))[1]).toEqual(["900.00", "1300.00"]);
  });

  it("keeps the rules of a form that was opened before the fix", () => {
    const old = toProductInput(product, []);
    delete old.pricingBase;
    old.variants = old.variants.map((v) => ({ ...v, rule: undefined }));
    expect(limits(save(old))[1]).toEqual(["800.00", "1200.00"]);
  });

  it("keeps a different fineness until the seller picks another one", () => {
    const stored = {
      ...product,
      variants: [product.variants[0], { ...product.variants[1], finenessId: 4 }],
    };
    const input = toProductInput(stored, []);
    expect(save(input, stored).map((v) => v.finenessId)).toEqual([3, 4]);
    const quick = quickFromInput(7, input);
    const same = applyQuick(input, { ...quick, category: "earrings" });
    expect(save(same, stored).map((v) => v.finenessId)).toEqual([3, 4]);
    expect(limits(save(same, stored))[1]).toEqual(["800.00", "1200.00"]);
    const other = applyQuick(input, { ...quick, fineness: "5" });
    expect(save(other, stored).map((v) => v.finenessId)).toEqual([5, 5]);
  });

  it("shows the rule of the next size when the first one is removed", () => {
    const input = toProductInput(product, []);
    input.pricing = { ...input.pricing, markupPercent: "20" };
    const left = { ...input, ...withoutVariant(input, "v11") };
    expect(left.pricing).toMatchObject({ minPrice: "800.00", maxPrice: "1200.00" });
    expect(save(left).map((v) => v.rule)).toEqual([
      { ...rule("800.00", "1200.00"), markupPercent: "20" },
    ]);
  });

  it("marks the fields that differ and refuses a limit that crosses one of a size", () => {
    const input = toProductInput(product, []);
    expect([...mixedFields(input)]).toEqual(["minPrice", "maxPrice"]);
    const changed = { ...input, pricing: { ...input.pricing, maxPrice: "300" } };
    expect([...mixedFields(changed)]).toEqual(["minPrice"]);
    expect(variantRule(changed, changed.variants[1])).toMatchObject({
      minPrice: "800.00",
      maxPrice: "300",
    });
    const checked = metalStep.safeParse(changed);
    expect(checked.success ? {} : pathErrors(checked.error)).toEqual({
      "pricing.maxPrice": "maxBelowMinSize",
    });
  });

  it("gives a new product one rule for all sizes", () => {
    const body = toProductRequest(
      {
        ...EMPTY_INPUT,
        pricingMode: "METAL_LINKED",
        pricing: rule("", "900"),
        variants: [EMPTY_INPUT.variants[0], { ...EMPTY_INPUT.variants[0], key: "v2" }],
      },
      [],
      null,
    );
    expect(limits(body.variants)).toEqual([
      [null, "900"],
      [null, "900"],
    ]);
  });
});

describe("the form checks what the backend checks (#540)", () => {
  const input = toProductInput(product, []);

  it.each(["laborPerGram", "laborFixed", "stonePrice", "markupPercent"] as const)(
    "sends an emptied %s as 0",
    (key) => {
      const pricing = { ...rule("", ""), [key]: "" };
      const body = toProductRequest(
        { ...EMPTY_INPUT, pricingMode: "METAL_LINKED", pricing },
        [],
        null,
      );
      expect(body.variants[0].rule?.[key]).toBe("0");
    },
  );

  it("writes 0 to every size when a field is emptied", () => {
    const sent = save({ ...input, pricing: { ...input.pricing, laborPerGram: "" } });
    expect(sent.map((v) => v.rule?.laborPerGram)).toEqual(["0", "0"]);
  });

  it("takes a markup up to 999.99", () => {
    const check = (markupPercent: string) => {
      const r = metalStep.safeParse({ ...input, pricing: { ...input.pricing, markupPercent } });
      return r.success ? {} : pathErrors(r.error);
    };
    expect(check("999,99")).toEqual({});
    expect(check("1000")).toEqual({ "pricing.markupPercent": "percentInvalid" });
  });

  it("asks for the laboratory of a certificate number", () => {
    const stone = {
      key: "s",
      type: "DIAMOND",
      origin: "NATURAL",
      carat: "",
      count: "1",
      certificateLab: " ",
      certificateNumber: "123",
    };
    const r = stonesStep.safeParse({ stones: [stone] });
    expect(r.success ? {} : pathErrors(r.error)).toEqual({
      "stones.0.certificateLab": "certificateLabRequired",
    });
    expect(stonesStep.safeParse({ stones: [{ ...stone, certificateLab: "GIA" }] }).success).toBe(
      true,
    );
  });
});
