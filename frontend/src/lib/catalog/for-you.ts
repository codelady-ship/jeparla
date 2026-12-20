import { matchesQuery } from "@/lib/search/normalize";
import type { ProductSummary } from "@/types/api";

/**
 * Personal suggestions (#403), worked out in the browser from what it already remembers. The
 * catalog's own order never changes, and no paid placement takes part.
 */
export type Signals = {
  /** Products opened before, newest first. */
  viewed: readonly number[];
  favorites: readonly number[];
  cart: readonly number[];
  /** Searches, newest first. */
  searches: readonly string[];
};

const WEIGHT = { viewed: 1, favorites: 2, cart: 3, search: 3 } as const;

/** The remembered products to look up, strongest signal first. */
export const signalIds = (s: Signals, max = 24): number[] =>
  [...new Set([...s.cart, ...s.favorites, ...s.viewed])].slice(0, max);

function closeness(a: ProductSummary, b: ProductSummary): number {
  const [low, high] = [Number(a.priceFrom.amount), Number(b.priceFrom.amount)].sort(
    (x, y) => x - y,
  );
  return high > 0 ? low / high : 0;
}

/** How alike two pieces are: the kind counts most, then metal, stones and price. */
const alike = (a: ProductSummary, b: ProductSummary) =>
  Number(a.categoryId === b.categoryId) * 4 +
  Number(
    a.materialKind === b.materialKind &&
      (a.materialKind === "FASHION" ? a.material === b.material : a.metal === b.metal),
  ) *
    2 +
  Number(a.hasStones === b.hasStones) +
  closeness(a, b);

/**
 * Up to `limit` candidates, the best match first. At most half are of one category, so the list
 * never becomes rings only. Pieces the visitor already knows and
 * pieces out of stock are left out.
 */
export function forYou(
  signals: Signals,
  known: ProductSummary[],
  candidates: ProductSummary[],
  limit: number,
): ProductSummary[] {
  const seen = new Set([...signals.viewed, ...signals.favorites, ...signals.cart]);
  const weight = (id: number) =>
    Number(signals.cart.includes(id)) * WEIGHT.cart +
    Number(signals.favorites.includes(id)) * WEIGHT.favorites +
    Number(signals.viewed.includes(id)) * WEIGHT.viewed;
  const searched = (p: ProductSummary) =>
    signals.searches.some((q) => Object.values(p.name).some((n) => n && matchesQuery(n, q)));
  const ranked = candidates
    .filter((p) => !seen.has(p.id) && p.stockStatus !== "OUT_OF_STOCK")
    .map((p) => ({
      p,
      score:
        known.reduce((sum, k) => sum + weight(k.id) * alike(p, k), 0) +
        Number(searched(p)) * WEIGHT.search * 8,
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.p.id - b.p.id);
  const perCategory = new Map<number, number>();
  const picked: ProductSummary[] = [];
  for (const { p } of ranked) {
    const n = perCategory.get(p.categoryId) ?? 0;
    if (n >= Math.ceil(limit / 2)) continue;
    perCategory.set(p.categoryId, n + 1);
    picked.push(p);
    if (picked.length === limit) break;
  }
  return picked;
}

const OFF_KEY = "jeparla-for-you-off";

export function suggestionsOff(): boolean {
  try {
    return globalThis.localStorage?.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSuggestionsOff(off: boolean): void {
  try {
    if (off) globalThis.localStorage?.setItem(OFF_KEY, "1");
    else globalThis.localStorage?.removeItem(OFF_KEY);
  } catch {
    // Storage blocked: the choice lasts until the page is closed.
  }
}
