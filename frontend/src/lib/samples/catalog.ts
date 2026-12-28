import { activeFilters } from "@/lib/catalog/filters";
import { matchesQuery } from "@/lib/search/normalize";
import type { Category, ProductFilters } from "@/types/api";
import type { SampleProduct, SampleStore } from "@/types/sample";

export type SampleItem = { store: SampleStore; product: SampleProduct };

/** Filters a sample product can answer. Any other (price, weight, verified ...) leaves the samples out. */
const ANSWERED = ["category", "metal", "q", "city", "sort", "page", "size"] as const;

/** `slug` and the categories under it. */
function branch(categories: Category[], slug: string): Set<string> {
  const slugs = new Set([slug]);
  const ids = new Set(categories.filter((c) => c.slug === slug).map((c) => c.id));
  for (let grew = true; grew;) {
    grew = false;
    for (const c of categories)
      if (c.parentId !== null && ids.has(c.parentId) && !ids.has(c.id)) {
        ids.add(c.id);
        slugs.add(c.slug);
        grew = true;
      }
  }
  return slugs;
}

/**
 * Sample products (#646) for a catalog page, one of each store in turn. They are shown apart from the results: a
 * price of an old post and an unknown weight are never sorted, filtered or counted with real offers.
 */
export function sampleItems(
  stores: SampleStore[],
  filters: ProductFilters,
  categories: Category[],
  limit: number,
): SampleItem[] {
  if ((filters.page ?? 0) > 0) return [];
  const rest = Object.fromEntries(
    Object.entries(filters).filter(([k]) => !(ANSWERED as readonly string[]).includes(k)),
  );
  if (activeFilters(rest as ProductFilters).length > 0) return [];
  const wanted = filters.category ? branch(categories, filters.category) : null;
  return stores
    .filter((s) => !filters.city || s.city === filters.city)
    .flatMap((store) =>
      store.products
        .filter(
          (p) =>
            (!wanted || (p.categorySlug !== null && wanted.has(p.categorySlug))) &&
            (!filters.metal || p.metal === filters.metal) &&
            matchesQuery(`${Object.values(p.name).join(" ")} ${store.name}`, filters.q ?? ""),
        )
        .map((product, turn) => ({ store, product, turn })),
    )
    .sort((a, b) => a.turn - b.turn)
    .slice(0, limit)
    .map(({ store, product }) => ({ store, product }));
}

/** Sample stores for the store list; none while it is filtered by a service, which a sample never offers. */
export const sampleStoresFor = (
  stores: SampleStore[],
  { q, city, service }: { q?: string; city?: string; service?: string },
) =>
  service
    ? []
    : stores.filter(
        (s) => (!city || s.city === city) && matchesQuery(`${s.name} ${s.city ?? ""}`, q ?? ""),
      );

export type Gap = "material" | "fineness" | "weight" | "price";

/** What the store has not said about a product, in reading order. A fineness exists for precious metal only. */
export function gaps(p: SampleProduct): Gap[] {
  return [
    !p.metal && !p.material && "material",
    !p.material && !p.fineness && "fineness",
    !p.weightGrams && "weight",
    !p.price && "price",
  ].filter((g): g is Gap => Boolean(g));
}
