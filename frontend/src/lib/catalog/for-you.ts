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

/** The main category of each subcategory: engagement and wedding rings are both rings. */
export type Kinds = Readonly<Record<number, number>>;

/**
 * The remembered products to look up. Each signal first gets an equal share of its newest
 * pieces, so a long list of favorites does not push out what was opened a minute ago.
 */
export function signalIds(s: Signals, max = 24): number[] {
  // The cart and the favorites are stored oldest first.
  const lists = [[...s.cart].reverse(), [...s.favorites].reverse(), [...s.viewed]];
  const share = Math.floor(max / lists.length);
  return [...new Set([...lists.flatMap((l) => l.slice(0, share)), ...lists.flat()])].slice(0, max);
}

function closeness(a: ProductSummary, b: ProductSummary): number {
  const [low, high] = [Number(a.priceFrom.amount), Number(b.priceFrom.amount)].sort(
    (x, y) => x - y,
  );
  return high > 0 ? low / high : 0;
}

/** How alike two pieces are: the category counts most, then the kind, metal, stones and price. */
const alike = (a: ProductSummary, b: ProductSummary, kind: (p: ProductSummary) => number) =>
  (a.categoryId === b.categoryId ? 4 : kind(a) === kind(b) ? 3 : 0) +
  Number(
    a.materialKind === b.materialKind &&
      (a.materialKind === "FASHION" ? a.material === b.material : a.metal === b.metal),
  ) *
    2 +
  Number(a.hasStones === b.hasStones) +
  closeness(a, b);

/**
 * Up to `limit` candidates, the best match first. At most half are of one kind, so the list
 * never becomes rings only. Pieces the visitor already knows and
 * pieces out of stock are left out.
 */
export function forYou(
  signals: Signals,
  known: ProductSummary[],
  candidates: ProductSummary[],
  limit: number,
  kinds: Kinds = {},
): ProductSummary[] {
  const kind = (p: ProductSummary) => kinds[p.categoryId] ?? p.categoryId;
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
        known.reduce((sum, k) => sum + weight(k.id) * alike(p, k, kind), 0) +
        Number(searched(p)) * WEIGHT.search * 8,
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.p.id - b.p.id);
  const perKind = new Map<number, number>();
  const picked: ProductSummary[] = [];
  for (const { p } of ranked) {
    const n = perKind.get(kind(p)) ?? 0;
    if (n >= Math.ceil(limit / 2)) continue;
    perKind.set(kind(p), n + 1);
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
