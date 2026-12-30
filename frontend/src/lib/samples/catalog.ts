import { METALS } from "@/lib/catalog/filters";
import { activeFilters } from "@/lib/catalog/filters";
import { compareDecimal } from "@/lib/pricing";
import { matchesQuery } from "@/lib/search/normalize";
import type {
  Category,
  Decimal,
  MaterialCount,
  Page,
  ProductFilters,
  ProductSummary,
  StoreSummary,
} from "@/types/api";
import type { FoundSample, SampleStore } from "@/types/sample";
import { isSample, sampleSlug, type CatalogItem, type SampleItem } from "./item";

export * from "./item";

export function findSample(stores: SampleStore[], slug: string): SampleItem | null {
  for (const store of stores) {
    if (!slug.startsWith(`${store.slug}-`)) continue;
    const product = store.products.find((p) => sampleSlug({ store, product: p }) === slug);
    if (product) return { store, product };
  }
  return null;
}

/** Filters a prepared product can answer. Any other (verified, in stock, stones ...) leaves them all out. */
const ANSWERED: (keyof ProductFilters)[] = [
  "q",
  "category",
  "store",
  "kind",
  "metal",
  "material",
  "fineness",
  "minWeight",
  "maxWeight",
  "minPrice",
  "maxPrice",
  "city",
];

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

/** An unknown value is in no range: it is never guessed. */
const within = (value: Decimal | undefined | null, min?: Decimal, max?: Decimal) =>
  (min === undefined && max === undefined) ||
  (value != null &&
    (min === undefined || compareDecimal(value, min) >= 0) &&
    (max === undefined || compareDecimal(value, max) <= 0));

/**
 * The prepared products a catalog query finds, one of each store in turn. `matches` is what the API's search finds
 * for the words (`api.searchSamples`: synonyms and typos too); without it the words are looked up in the names.
 */
export function sampleItems(
  stores: SampleStore[],
  filters: ProductFilters,
  categories: Category[],
  matches?: FoundSample[] | null,
): SampleItem[] {
  const found = matches && new Set(matches.map((m) => `${m.store} ${m.ref}`));
  if (filters.collection || activeFilters(filters).some((f) => !ANSWERED.includes(f.key)))
    return [];
  const wanted = filters.category ? branch(categories, filters.category) : null;
  return stores
    .filter(
      (s) =>
        (!filters.city || s.city === filters.city) &&
        (!filters.store || filters.store.includes(s.slug)),
    )
    .flatMap((store) =>
      store.products
        .filter(
          (p) =>
            (!wanted || (p.categorySlug !== null && wanted.has(p.categorySlug))) &&
            (!filters.metal || p.metal === filters.metal) &&
            (!filters.kind || (filters.kind === "PRECIOUS" ? p.metal : p.material) !== null) &&
            (!filters.fineness || (p.fineness !== null && filters.fineness.includes(p.fineness))) &&
            within(p.weightGrams, filters.minWeight, filters.maxWeight) &&
            within(p.price?.amount, filters.minPrice, filters.maxPrice) &&
            (!filters.material || (!!p.material && filters.material.includes(p.material))) &&
            (found
              ? found.has(`${store.slug} ${p.ref}`)
              : matchesQuery(`${Object.values(p.name).join(" ")} ${store.name}`, filters.q ?? "")),
        )
        .map((product, turn) => ({ store, product, turn })),
    )
    .sort((a, b) => a.turn - b.turn)
    .map(({ store, product }) => ({ store, product }));
}

const pageOf = (
  content: CatalogItem[],
  page: number,
  size: number,
  totalElements: number,
): Page<CatalogItem> => ({
  content,
  page,
  size,
  totalElements,
  totalPages: Math.ceil(totalElements / size),
});

/** The page with the prepared products after the last real one, counted and paged as one list. */
export function withSamples(real: Page<ProductSummary>, samples: SampleItem[]): Page<CatalogItem> {
  const from = real.page * real.size - real.totalElements;
  return pageOf(
    [...real.content, ...samples.slice(Math.max(0, from), Math.max(0, from + real.size))],
    real.page,
    real.size,
    real.totalElements + samples.length,
  );
}

/** The largest page the API gives. */
const CHUNK = 96;

const SORTED = {
  price_asc: { value: (i) => (isSample(i) ? i.product.price?.amount : i.priceFrom.amount), way: 1 },
  price_desc: {
    value: (i) => (isSample(i) ? i.product.price?.amount : i.priceFrom.amount),
    way: -1,
  },
  weight_asc: { value: (i) => (isSample(i) ? i.product.weightGrams : i.weightGrams), way: 1 },
} satisfies Record<string, { value: (i: CatalogItem) => Decimal | null | undefined; way: 1 | -1 }>;

/**
 * One page of the catalog with the prepared products in it. By price and weight they take their place among the
 * others, an unknown one last; in every other order they follow them. `list` asks the API for real products.
 */
export async function mergedPage(
  filters: ProductFilters & { size: number },
  samples: SampleItem[],
  list: (f: ProductFilters) => Promise<Page<ProductSummary>>,
): Promise<Page<CatalogItem>> {
  const { page = 0, size, sort } = filters;
  const order = sort && sort in SORTED ? SORTED[sort as keyof typeof SORTED] : null;
  if (!order || samples.length === 0) return withSamples(await list(filters), samples);

  // Real products that can be on this page: every sample may stand before them, or none.
  const start = page * size;
  const first = Math.floor(Math.max(0, start - samples.length) / CHUNK);
  const last = Math.floor((start + size - 1) / CHUNK);
  const chunks = await Promise.all(
    Array.from({ length: last - first + 1 }, (_, i) =>
      list({ ...filters, page: first + i, size: CHUNK }),
    ),
  );
  // Stable: at the same value the real product comes first.
  const merged = [...chunks.flatMap((c) => c.content as CatalogItem[]), ...samples].sort((a, b) => {
    const [x, y] = [order.value(a), order.value(b)];
    return x && y ? order.way * compareDecimal(x, y) : Number(!x) - Number(!y);
  });
  const skipped = first * CHUNK;
  return pageOf(
    merged.slice(start - skipped, start - skipped + size),
    page,
    size,
    chunks[0].totalElements + samples.length,
  );
}

/** Prepared stores for the store list; none while it is filtered by a service, which they never offer. */
export const sampleStoresFor = (
  stores: SampleStore[],
  { q, city, service }: { q?: string; city?: string; service?: string },
) =>
  service
    ? []
    : stores.filter(
        (s) =>
          !s.joined &&
          (!city || s.city === city) &&
          matchesQuery(`${s.name} ${s.city ?? ""}`, q ?? ""),
      );

const UNCHECKED = "NONE" as const;

/** A prepared store as the store card shows it: nothing checked, no logo. */
export function asStoreSummary(store: SampleStore): StoreSummary {
  const materials = [...new Set(store.products.map((p) => p.material).filter((m) => m !== null))];
  const metals = METALS.filter((m) => store.products.some((p) => p.metal === m));
  return {
    id: 0,
    slug: store.slug,
    name: store.name,
    city: store.city ?? "",
    logoUrl: null,
    verification: { seller: UNCHECKED, documents: UNCHECKED, expertise: UNCHECKED },
    productCount: store.products.length,
    sellerKind: store.sellerKind,
    openingHours: store.openingHours ?? "",
    geo: null,
    ...(materials.length > 0 && { materials }),
    ...(store.sellerKind === "PRECIOUS" && { metals }),
  };
}

/**
 * The metals and materials (#640) with the prepared products counted in, each by what is written about it: a product
 * whose material is not known is counted nowhere.
 */
export function countSampleMaterials(
  counts: MaterialCount[],
  stores: SampleStore[],
): MaterialCount[] {
  const all = new Map(counts.map((c) => [c.metal ?? c.material, { ...c }]));
  for (const { metal, material } of stores.flatMap((s) => s.products)) {
    const key = metal ?? material;
    if (!key) continue;
    const found = all.get(key);
    if (found) found.productCount += 1;
    else all.set(key, { metal, material: metal ? null : material, productCount: 1 });
  }
  return [...all.values()];
}

/** The categories with the prepared products counted in. */
export function countSamples(categories: Category[], stores: SampleStore[]): Category[] {
  if (stores.length === 0) return categories;
  return categories.map((c) => ({
    ...c,
    productCount: c.productCount + sampleItems(stores, { category: c.slug }, categories).length,
  }));
}
