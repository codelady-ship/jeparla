import type { ProductInput } from "@/types/merchant";
import { plainDecimal, variantRule } from "./variant-rules";

/**
 * Unsaved edits of a product against what the server has now (#528). The draft lives in the
 * browser for days; meanwhile the product may change in the quick table, on the pricing page, in
 * AI Studio or in another tab. What the seller did not touch follows the server, an unsaved edit
 * stays, and where both changed the same thing the saved product wins.
 */

/** Saved as one: half of a price rule or half of a metal change makes no sense. */
const PRICE_KEYS = [
  "materialKind",
  "metal",
  "fineness",
  "material",
  "notPreciousConfirmed",
  "pricingMode",
  "pricing",
  "pricingBase",
  "variants",
] as const satisfies readonly (keyof ProductInput)[];
const IMAGE_KEYS = ["images", "seenImages"] as const satisfies readonly (keyof ProductInput)[];

const isStored = (id: string) => /^img\d+$/.test(id);

/** Texts without outer spaces, numbers in one spelling, empty lines out. */
function plain(value: unknown): unknown {
  if (typeof value === "string") {
    const v = value.trim();
    return /^\d+([.,]\d*)?$/.test(v) ? plainDecimal(v) : v;
  }
  if (Array.isArray(value)) return value.map(plain).filter((v) => v !== "");
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => [k, plain(v)]),
    );
  return value ?? null;
}

/** A linked price is left out: it moves with the metal every day and nobody edited it. */
const priceContent = (p: ProductInput) => ({
  kind: p.materialKind,
  metal: p.metal,
  material: p.material,
  confirmed: p.notPreciousConfirmed,
  mode: p.pricingMode,
  variants: p.variants.map((v) => ({
    size: v.size,
    weight: v.weightGrams,
    stock: v.stockStatus,
    fineness: v.fineness ?? p.fineness,
    price: p.pricingMode === "METAL_LINKED" ? variantRule(p, v) : v.price,
  })),
});

/** What one part of the form says, without form keys and signed links. */
function content(p: ProductInput, key: keyof ProductInput): string {
  const value =
    key === "variants"
      ? priceContent(p)
      : key === "stones"
        ? p.stones.map((s) => ({ ...s, key: null }))
        : key === "evidence"
          ? Object.entries(p.evidence ?? {}).map(([kind, e]) => [
              kind,
              e?.url.startsWith("data:") ? e.url : "stored",
            ])
          : p[key];
  return JSON.stringify(plain(value));
}

const sameImages = (a: ProductInput, b: ProductInput) =>
  a.images.map((i) => i.id).join() === b.images.map((i) => i.id).join();

/** New photos and the order of the draft stay; photos added or deleted elsewhere are followed. */
function mergeImages(base: ProductInput | undefined, draft: ProductInput, server: ProductInput) {
  if (!base || sameImages(base, draft)) return server.images;
  const saved = new Map(server.images.map((i) => [i.id, i]));
  const known = new Set([...base.images, ...draft.images].map((i) => i.id));
  return [
    ...draft.images.flatMap((i) => (isStored(i.id) ? (saved.get(i.id) ?? []) : i)),
    ...server.images.filter((i) => !known.has(i.id)),
  ];
}

export type Rebased = {
  input: ProductInput;
  /** Something in the draft gave way to the saved product: the seller is told. */
  outdated: boolean;
  /** Nothing unsaved is left. */
  clean: boolean;
};

/** `base` is the product the draft began from; a draft from before #528 has none. */
export function rebaseDraft(
  base: ProductInput | undefined,
  draft: ProductInput,
  server: ProductInput,
): Rebased {
  const out: ProductInput = { ...server };
  let outdated = false;
  let clean = true;

  const keys = new Set([...Object.keys(draft), ...Object.keys(server)] as (keyof ProductInput)[]);
  for (const k of [...PRICE_KEYS, ...IMAGE_KEYS]) keys.delete(k);
  keys.add("variants");
  for (const key of keys) {
    const now = content(server, key);
    const mine = content(draft, key);
    if (mine === now) continue;
    if (base && content(base, key) === now) {
      const part = key === "variants" ? PRICE_KEYS : [key];
      for (const k of part) Object.assign(out, { [k]: draft[k] });
      clean = false;
    } else outdated = true;
  }

  out.images = mergeImages(base, draft, server);
  if (!sameImages(out, server)) clean = false;
  if (!sameImages(out, draft)) outdated = true;
  return { input: out, outdated, clean };
}
