import type { IsoDate } from "./api";

/** Periods of the interest panels (#359), in days. */
export const INTEREST_DAYS = [7, 30, 90] as const;
export type InterestDays = (typeof INTEREST_DAYS)[number];

/** Counts only: no buyer is named (#359, privacy). */
export type InterestCounts = {
  favorites: number;
  cartAdds: number;
  contactClicks: number;
  priceAlerts: number;
};

export const INTEREST_KEYS = ["favorites", "cartAdds", "contactClicks", "priceAlerts"] as const;

export type InterestProduct = InterestCounts & {
  productId: number;
  slug: string;
  name: string;
  imageUrl: string | null;
  lastActivityAt: IsoDate | null;
};

/** GET /api/v1/merchant/store/interest?days= */
export type MerchantInterest = {
  days: number;
  totals: InterestCounts;
  products: InterestProduct[];
};

/** One row of GET /api/v1/admin/interest?days=&storeId=&page=&size= */
export type AdminInterestRow = InterestProduct & {
  store: { id: number; name: string; slug: string };
};

export const parseInterestDays = (raw: string | string[] | undefined): InterestDays =>
  INTEREST_DAYS.find((d) => String(d) === (Array.isArray(raw) ? raw[0] : raw)) ?? 30;
