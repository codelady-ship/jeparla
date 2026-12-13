import Big from "big.js";
import { routing } from "@/i18n/routing";
import type { IsoDate, Money, ProductSummary } from "@/types/api";

/**
 * Price targets (#359): the buyer names a price and gets a notification when the product
 * reaches it or goes below. Kept in the account only (backend /api/v1/price-alerts), so a
 * guest is asked to sign in first.
 */
export type PriceAlert = {
  product: ProductSummary;
  target: Money;
  createdAt: IsoDate;
  /** When the target was reached and the buyer was told; null while waiting. */
  notifiedAt: IsoDate | null;
};

/**
 * The buyer's notice settings (#359, #365): price and store e-mails, and whether news of
 * the stores they like (a product of it in the favourites) arrives at all.
 */
export type PriceAlertSettings = { emailEnabled: boolean; storeNewsEnabled: boolean };

export const MAX_PRICE_ALERTS = 100;

export type TargetResult =
  { ok: true; amount: string } | { ok: false; error: "invalid" | "notBelow" };

/**
 * Reads the amount the buyer typed ("120", "120,5", "120.50"). It must be a positive amount
 * with at most two decimals and below the current price: a target at or above the price is
 * already reached. Decimal maths, never floats.
 */
export function parseTarget(raw: string, current: Money): TargetResult {
  const text = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) return { ok: false, error: "invalid" };
  const amount = new Big(text);
  if (amount.lte(0)) return { ok: false, error: "invalid" };
  try {
    if (amount.gte(new Big(current.amount))) return { ok: false, error: "notBelow" };
  } catch {
    // An unreadable current price: the backend decides.
  }
  return { ok: true, amount: amount.toFixed(2) };
}

/** True once the current price is at or below the target (same currency only). */
export function targetReached(target: Money, now: Money): boolean {
  if (target.currency !== now.currency) return false;
  try {
    return new Big(now.amount).lte(target.amount);
  } catch {
    return false;
  }
}

/**
 * A notification link (#138, #359) as a path inside this site, without the locale (the
 * locale-aware Link adds the visitor's own). Links to other sites are not followed: null.
 */
export function notificationHref(link: string | null, siteUrl: string): string | null {
  if (!link) return null;
  let path = link.trim();
  if (path.startsWith(siteUrl)) path = path.slice(siteUrl.length) || "/";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  const [first, ...rest] = path.slice(1).split("/");
  if ((routing.locales as readonly string[]).includes(first ?? "")) path = `/${rest.join("/")}`;
  return path;
}
