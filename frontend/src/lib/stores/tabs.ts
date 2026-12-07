import type { SearchParams } from "@/lib/catalog/filters";

/**
 * The two sections of a store page (#349): "Kataloqumuz" (the product catalog, the default)
 * and "Paylaşımlarımız" (the store's photo and video posts).
 */
export const STORE_TABS = ["catalog", "posts"] as const;
export type StoreTab = (typeof STORE_TABS)[number];

/** Posts per page of the store's posts grid (3 columns, 4 rows). */
export const POSTS_PAGE_SIZE = 12;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Which section the store page opens with: the posts only for an explicit `?tab=posts`,
 * otherwise the catalog. The canonical `/stores/{slug}` therefore always opens on the catalog,
 * and both sections are in its HTML either way.
 */
export function pickStoreTab(sp: SearchParams): StoreTab {
  return first(sp.tab) === "posts" ? "posts" : "catalog";
}

/** Zero-based page of the posts grid from `?postsPage=`; 0 for anything else. */
export function postsPage(sp: SearchParams): number {
  const n = Number(first(sp.postsPage));
  return Number.isInteger(n) && n > 0 && n < 1000 ? n : 0;
}

/** Link to one section (and posts page) of a store; the catalog is the canonical store URL. */
export function storeTabHref(slug: string, tab: StoreTab, page = 0): string {
  if (tab === "catalog") return `/stores/${slug}`;
  const params = new URLSearchParams({ tab });
  if (page > 0) params.set("postsPage", String(page));
  return `/stores/${slug}?${params}`;
}
