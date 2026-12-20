import type { CampaignInput, CampaignKind, DiscountType, FloorType } from "@/types/smart-pricing";

/** Products of one request (backend `BulkStatusRequest.MAX_IDS` and `CampaignRequest`). */
export const MAX_PRODUCTS = 100;

/** Prices (sizes x days) the backend answers in one preview (`MAX_PREVIEW_PRICES`, #384). */
export const MAX_PREVIEW_PRICES = 10_000;

/** A typed number with at most 2 decimals as the backend reads it ("12,5" -> "12.5"); null when it is not one. */
export function decimalInput(value: string): string | null {
  const v = value.trim().replace(",", ".");
  return /^\d{1,8}(\.\d{1,2})?$/.test(v) ? v : null;
}

/** "2026-12-15" -> "15.12.2026" */
export const dayLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");

/** The calendar day `days` after `iso` (yyyy-MM-dd). */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Days from `from` to `to`, both included; NaN for an empty or broken date. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/**
 * Splits a campaign's products so that each preview stays under the backend's limit (#386): the
 * seller sees the whole plan, the server never answers more than 10 000 prices at once. A product
 * with the most sizes (10) over the longest campaign (90 days) fits into one part.
 */
export function previewParts(
  products: readonly { id: number; variantCount: number }[],
  days: number,
): number[][] {
  const room = Math.max(1, Math.floor(MAX_PREVIEW_PRICES / Math.max(1, days)));
  const parts: number[][] = [];
  let used = 0;
  for (const p of products) {
    const size = Math.max(1, p.variantCount);
    if (parts.length === 0 || used + size > room) {
      parts.push([]);
      used = 0;
    }
    parts[parts.length - 1].push(p.id);
    used += size;
  }
  return parts;
}

export type RuleForm = { markup: string; minBelow: string; maxAbove: string; linkFixed: boolean };

/** Body of POST /merchant/pricing/{preview,apply}, or the error key per field. */
export function ruleBody(ids: number[], form: RuleForm) {
  const errors: Partial<Record<"form" | keyof RuleForm, string>> = {};
  const read = (key: "markup" | "minBelow" | "maxAbove") => {
    if (form[key].trim() === "") return undefined;
    const v = decimalInput(form[key]);
    if (v === null) errors[key] = "numberInvalid";
    return v ?? undefined;
  };
  const markupPercent = read("markup");
  const minBelowPercent = read("minBelow");
  const maxAbovePercent = read("maxAbove");
  if (ids.length === 0) errors.form = "noProducts";
  else if (ids.length > MAX_PRODUCTS) errors.form = "tooManyProducts";
  else if (
    Object.keys(errors).length === 0 &&
    !markupPercent &&
    !minBelowPercent &&
    !maxAbovePercent
  )
    errors.form = "ruleEmpty";
  if (Object.keys(errors).length > 0) return { ok: false as const, errors };
  return {
    ok: true as const,
    body: { ids, markupPercent, minBelowPercent, maxAbovePercent, linkFixed: form.linkFixed },
  };
}

export type DiscountForm = {
  name: string;
  kind: CampaignKind;
  discountType: DiscountType;
  discountValue: string;
  floorType: FloorType;
  floorValue: string;
  startsOn: string;
  endsOn: string;
};

/** Body of POST /merchant/campaigns (and /preview), or the error key per field. */
export function campaignBody(productIds: number[], form: DiscountForm) {
  const errors: Partial<Record<"form" | keyof DiscountForm, string>> = {};
  const discountValue = decimalInput(form.discountValue);
  const floorValue = decimalInput(form.floorValue);
  if (!form.name.trim()) errors.name = "required";
  if (discountValue === null || Number(discountValue) === 0) errors.discountValue = "numberInvalid";
  if (floorValue === null || (form.floorType === "FIXED" && Number(floorValue) === 0))
    errors.floorValue = "numberInvalid";
  if (!form.startsOn) errors.startsOn = "required";
  if (!form.endsOn) errors.endsOn = "required";
  else if (form.startsOn && form.endsOn < form.startsOn) errors.endsOn = "endBeforeStart";
  if (productIds.length === 0) errors.form = "noProducts";
  else if (productIds.length > MAX_PRODUCTS) errors.form = "tooManyProducts";
  if (Object.keys(errors).length > 0) return { ok: false as const, errors };
  const body: CampaignInput = {
    ...form,
    name: form.name.trim(),
    discountValue: discountValue!,
    floorValue: floorValue!,
    productIds,
  };
  return { ok: true as const, body };
}
