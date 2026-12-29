/**
 * Smart Pricing in the seller cabinet (#360). Mirrors the backend DTOs `PricingExampleDto`,
 * `PricingPreviewDto`, `CampaignDto` and `CampaignPreviewDto`. Amounts are decimal strings and
 * every price here was computed by the backend.
 */
import type { Decimal, LocalizedText, MetalType, Money, PricingMode } from "./api";

export type PricingExample = {
  metal: MetalType;
  fineness: number;
  weightGrams: Decimal;
  /** Pure metal, AZN per gram, and the day of the quote. */
  gramPrice: Money;
  quoteDate: string;
  markupPercent: Decimal;
  metalValue: Money;
  markup: Money;
  price: Money;
};

export type PricingPreviewVariant = {
  id: number;
  sku: string;
  size: string | null;
  weightGrams: Decimal;
  metal: MetalType;
  fineness: number;
  /** The mode now: FIXED means this price would become metal-linked. */
  pricingMode: PricingMode;
  gramPrice: Money;
  quoteDate: string;
  current: Money;
  metalValue: Money;
  labor: Money;
  stone: Money;
  markup: Money;
  markupPercent: Decimal;
  minPrice: Decimal | null;
  maxPrice: Decimal | null;
  clamped: "MIN" | "MAX" | null;
  price: Money;
};

export type PricingPreview = {
  products: {
    id: number;
    ok: boolean;
    code: string | null;
    message: string | null;
    variants: PricingPreviewVariant[];
  }[];
};

export type CampaignKind = "DAILY_DECREASE" | "SPECIAL" | "HOLIDAY";
export type DiscountType = "PERCENT" | "AMOUNT";
export type FloorType = "METAL_PERCENT" | "FIXED";
export type CampaignStatus = "SCHEDULED" | "RUNNING" | "PAUSED" | "ENDED";

export type CampaignInput = {
  name: string;
  kind: CampaignKind;
  discountType: DiscountType;
  discountValue: Decimal;
  floorType: FloorType;
  floorValue: Decimal;
  startsOn: string;
  endsOn: string;
  productIds: number[];
};

export type Campaign = CampaignInput & { id: number; status: CampaignStatus; createdAt: string };

/** A coming holiday a campaign can be planned for; `date` is its next day. */
export type Holiday = { id: number; name: LocalizedText; date: string };

export type CampaignPreviewVariant = {
  productId: number;
  variantId: number;
  sku: string;
  size: string | null;
  /** The seller's price without the campaign. */
  price: Money;
  /** The lowest campaign price at today's metal price; null when it is not known. */
  floor: Money | null;
  days: { date: string; price: Money; atFloor: boolean }[];
};

export type CampaignPreview = { variants: CampaignPreviewVariant[] };
