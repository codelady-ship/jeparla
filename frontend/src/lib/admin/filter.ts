import { matchesQuery } from "@/lib/search/normalize";
import { bakuDay } from "@/lib/store-plan";

/**
 * Admin lists: free-text search (Azerbaijani letters folded) plus one status
 * filter. `text` picks the searchable words of a row.
 */
export function filterList<T extends { status: string }>(
  rows: readonly T[],
  q: string,
  status: string,
  text: (row: T) => string,
): T[] {
  const query = q.trim();
  return rows.filter(
    (r) => (status === "ALL" || r.status === status) && (!query || matchesQuery(text(r), query)),
  );
}

/** A status from ?status=, or the list's default when missing or unknown. */
export function pickStatus<S extends string>(raw: string, allowed: readonly S[], fallback: S): S {
  return (allowed as readonly string[]).includes(raw) ? (raw as S) : fallback;
}

/** The words of ?q=, no longer than the API takes. */
export const searchParam = (raw: string) => raw.trim().slice(0, 60);

/**
 * dd.mm.yyyy, the same in every locale: a plain date as it is, a full time as its day in Baku
 * (the API sends UTC, so after midnight in Baku the ISO text still has the day before, #526).
 */
export function shortDate(iso: string) {
  const day = iso.length > 10 ? bakuDay(new Date(iso)) : iso;
  const [y, m, d] = day.split("-");
  return `${d}.${m}.${y}`;
}

export const STORE_FILTERS = ["ALL", "PENDING", "APPROVED", "REJECTED", "BLOCKED"] as const;
export const PRODUCT_FILTERS = ["ALL", "IN_REVIEW", "APPROVED", "RETURNED", "INACTIVE"] as const;
export const CHECK_FILTERS = ["ALL", "PENDING", "VERIFIED", "REJECTED"] as const;
export const USER_FILTERS = ["ALL", "USER", "MERCHANT", "ADMIN"] as const;
export const REPORT_FILTERS = ["ALL", "OPEN", "RESOLVED", "DISMISSED"] as const;
export const AUDIT_FILTERS = [
  "ALL",
  "STORE",
  "PRODUCT",
  "CHECK",
  "DOCUMENT",
  "USER",
  "CATALOG",
  "PRICE",
  "REPORT",
  "SAMPLE_STORE",
  "TEAM_CHAT",
] as const;
