import type { LocalizedText } from "@/types/api";
import type { InterestCounts, InterestProduct } from "@/types/interest";

/**
 * Sample interest numbers (#359) for the demo panels only: derived from the product id so
 * they stay the same between renders, and labelled "sample data" in the UI. The real
 * numbers come from the backend.
 */
export function demoInterest(
  p: { id: number; slug: string; name: LocalizedText; imageUrl: string | null },
  days: number,
  now = new Date(),
): InterestProduct {
  const scale = (n: number) => Math.round((n * days) / 30);
  const seed = (p.id * 37) % 23;
  const favorites = scale(seed);
  const cartAdds = scale(Math.floor(seed / 2));
  const contactClicks = scale(Math.floor(seed / 3));
  const priceAlerts = scale(seed % 4);
  const any = favorites + cartAdds + contactClicks + priceAlerts > 0;
  const lastActivityAt = any
    ? new Date(now.getTime() - ((p.id * 7) % Math.max(days, 1)) * 86_400_000).toISOString()
    : null;
  return {
    productId: p.id,
    slug: p.slug,
    name: p.name,
    imageUrl: p.imageUrl,
    favorites,
    cartAdds,
    contactClicks,
    priceAlerts,
    lastActivityAt,
  };
}

/** Most interest first; ties by the latest activity. */
export function byInterest<T extends InterestProduct>(rows: T[]): T[] {
  const total = (r: InterestCounts) => r.favorites + r.cartAdds + r.contactClicks + r.priceAlerts;
  return [...rows].sort(
    (a, b) => total(b) - total(a) || (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""),
  );
}

export function sumInterest(rows: InterestCounts[]): InterestCounts {
  return rows.reduce(
    (s, r) => ({
      favorites: s.favorites + r.favorites,
      cartAdds: s.cartAdds + r.cartAdds,
      contactClicks: s.contactClicks + r.contactClicks,
      priceAlerts: s.priceAlerts + r.priceAlerts,
    }),
    { favorites: 0, cartAdds: 0, contactClicks: 0, priceAlerts: 0 },
  );
}
