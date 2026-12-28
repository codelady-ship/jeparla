import type { PricingInput, ProductInput, VariantInput } from "@/types/merchant";

/**
 * The form shows one pricing rule and one fineness for the whole product, the API keeps them per
 * variant and the bulk price rule gives each size its own limits (#530). A field the seller did
 * not change keeps the value of each size; a changed one is written to every size.
 */

const KEYS = [
  "laborPerGram",
  "laborFixed",
  "stonePrice",
  "markupPercent",
  "minPrice",
  "maxPrice",
] as const satisfies readonly (keyof PricingInput)[];

/** A typed decimal in one spelling: "3,50" and "3.5" are the same, empty is zero. */
export function plainDecimal(value: string): string {
  const v = value.trim().replace(",", ".");
  if (v === "") return "0";
  return /^\d+\.\d*$/.test(v) ? v.replace(/\.?0+$/, "") : v;
}

const same = (a: string, b: string) => plainDecimal(a) === plainDecimal(b);

/** The rule of one size: `own` with the fields of `pricing` that differ from `base` (as opened). */
export function mergeRule(
  pricing: PricingInput,
  base: PricingInput | undefined,
  own: PricingInput | undefined,
): PricingInput {
  if (!base || !own) return pricing;
  const out = { ...pricing };
  for (const k of KEYS) if (same(pricing[k], base[k])) out[k] = own[k];
  return out;
}

type Priced = Pick<ProductInput, "pricing" | "pricingBase">;

export const variantRule = (p: Priced, v: Pick<VariantInput, "rule">): PricingInput =>
  mergeRule(p.pricing, p.pricingBase, v.rule);

/** Pricing fields the seller has not changed and whose value is not the same for every size. */
export function mixedFields(
  p: Priced & { variants: Pick<VariantInput, "rule">[] },
): Set<keyof PricingInput> {
  const rules = p.variants.map((v) => variantRule(p, v));
  return new Set(KEYS.filter((k) => rules.some((r) => !same(r[k], rules[0][k]))));
}

/**
 * The product without one size. When the form showed the rule of that size, it now shows the rule
 * of the next one, so the fields never hold the limits of a size that is gone.
 */
export function withoutVariant(p: ProductInput, key: string): Partial<ProductInput> {
  const variants = p.variants.filter((v) => v.key !== key);
  const lead = variants.find((v) => v.rule)?.rule;
  if (!lead || !p.pricingBase) return { variants };
  const pricing = { ...p.pricing };
  const pricingBase = { ...p.pricingBase };
  for (const k of KEYS)
    if (same(p.pricing[k], p.pricingBase[k])) pricing[k] = pricingBase[k] = lead[k];
  return { variants, pricing, pricingBase };
}
