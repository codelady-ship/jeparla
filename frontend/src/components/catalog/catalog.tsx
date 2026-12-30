import { getTranslations } from "next-intl/server";
import { ProductGrid, ProductGridEmpty } from "@/components/product/product-grid";
import { countSampleMaterials, countSamples, isSample } from "@/lib/samples/catalog";
import { listCatalog, preparedStores } from "@/lib/samples/server";
import { JsonLd } from "@/components/seo/json-ld";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { itemList } from "@/lib/seo/json-ld";
import {
  activeFilters,
  PAGE_SIZE,
  parseFilters,
  toQuery,
  type SearchParams,
} from "@/lib/catalog/filters";
import type { ProductFilters } from "@/types/api";
import { pageOrLast } from "@/lib/catalog/page-or-last";
import { getLocale } from "next-intl/server";
import { ActiveFilterChips, Pagination, SortForm } from "./catalog-toolbar";
import { FilterFields, type FilterData } from "./filter-fields";
import { FilterSlot, FiltersProvider, FiltersSheet } from "./filters-sheet";

export type CatalogProps = {
  searchParams: Promise<SearchParams>;
  action?: string;
  category?: string;
  collection?: string;
  /** The page of one metal or material (#640): it is fixed there, and the filters of what a piece is made of are hidden. */
  madeOf?: Pick<ProductFilters, "metal" | "material">;
  listName?: string;
  /**
   * The unfiltered list shown in the static shell while the real one streams
   * (<CatalogSuspense>, #332): no ItemList and no filter fields (the streamed list has both),
   * and no card morph.
   */
  preview?: boolean;
};

/**
 * Filters, results and pagination. Reads the query, so it streams.
 * On /products everything is in the URL; a category page passes `category` and
 * `action`, which fixes the category and hides its filter. An occasion collection page
 * (#115) passes `collection` the same way, with its name for the ItemList.
 */
export async function Catalog({
  searchParams,
  action: ACTION = "/products",
  category,
  collection,
  madeOf,
  listName: fixedListName,
  preview = false,
}: CatalogProps) {
  const parsed = parseFilters(await searchParams);
  const copy = preview ? "page" : "request";
  // UI state (chips, links) leaves the fixed category out; the API query includes it. The
  // collection is never a URL parameter (parseFilters drops it): it is the page itself.
  const filters = {
    ...parsed,
    ...(category && { category: undefined }),
    ...(madeOf && { kind: undefined, metal: undefined, material: undefined }),
    // A bijouterie material has none of these (#701).
    ...(madeOf?.material && {
      fineness: undefined,
      shape: undefined,
      color: undefined,
      clarity: undefined,
      minCarat: undefined,
      maxCarat: undefined,
      hallmarkPhoto: undefined,
    }),
  };
  const [t, tc, locale, real, stores, finenesses, listed, prepared] = await Promise.all([
    getTranslations("Catalog"),
    getTranslations("Common"),
    getLocale(),
    api.listCategories(),
    api.listStores(),
    api.listFinenesses(),
    api.listMaterials().catch(() => null),
    preparedStores(copy),
  ]);
  const page = await pageOrLast(filters.page, (n) =>
    listCatalog(
      {
        ...filters,
        ...(category && { category }),
        ...(collection && { collection }),
        ...madeOf,
        page: n,
        size: PAGE_SIZE,
      },
      real,
      copy,
    ),
  );
  const categories = countSamples(real, prepared);
  const data: FilterData = {
    categories,
    stores: [...stores, ...prepared],
    finenesses: madeOf?.metal ? finenesses.filter((f) => f.metal === madeOf.metal) : finenesses,
    // Without the real counts (#640) the filter is left out rather than half true.
    materials: listed ? countSampleMaterials(listed, prepared) : [],
    cities: [...new Set([...stores, ...prepared].flatMap((s) => s.city ?? []))].sort((a, b) =>
      a.localeCompare(b, locale),
    ),
  };
  const activeCount = activeFilters(filters).length;
  const suggestions = categories
    .filter((c) => c.parentId === null && c.productCount > 0 && c.slug !== category)
    .slice(0, 6);

  const listName =
    fixedListName ?? categories.find((c) => c.slug === category)?.name[locale] ?? t("title");

  return (
    <FiltersProvider>
      <div className="grid gap-8 lg:grid-cols-[16rem_1fr]">
        {/* The products on this page of results, in order (schema.org ItemList), without the prepared ones, whose
            pages are not indexed. */}
        {!preview && (
          <JsonLd
            data={[
              itemList(
                listName,
                page.content.flatMap((p) =>
                  isSample(p)
                    ? []
                    : { name: p.name[locale], path: `/${locale}/products/${p.slug}` },
                ),
              ),
            ]}
          />
        )}
        <aside aria-label={t("filters")} className="hidden lg:block">
          {/* Rendered once; the mobile sheet borrows these fields while it is open. The
              preview leaves them out: they are hidden on phones, and the column keeps its
              width on wide screens until the streamed list brings them. */}
          {!preview && (
            <FilterSlot action={ACTION} applied={toQuery({ ...filters, page: undefined })}>
              <FilterFields
                id="f"
                filters={filters}
                data={data}
                hideCategory={Boolean(category)}
                hideMaterial={Boolean(madeOf)}
                bijouterie={Boolean(madeOf?.material)}
              />
            </FilterSlot>
          )}
        </aside>

        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <FiltersSheet
                labels={{ open: t("filters"), title: t("filters"), close: tc("close") }}
                count={activeCount}
              />
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {t("count", { count: page.totalElements })}
              </p>
            </div>
            <SortForm action={ACTION} filters={filters} />
          </div>

          <ActiveFilterChips action={ACTION} filters={filters} data={data} />
          {/* Keeps heading order h1 > h2 > h3 (card titles) for screen readers. */}
          <h2 className="sr-only">{t("results")}</h2>

          <ProductGrid
            products={page.content}
            morph={!preview}
            empty={
              <ProductGridEmpty title={t("emptyTitle")} text={t("emptyText")}>
                <ul className="mt-2 flex flex-wrap justify-center gap-2">
                  {suggestions.map((c) => (
                    <li key={c.id}>
                      <Link
                        // A category page drops ?category= (it is fixed there): go to the
                        // other category's own page (#545).
                        href={category ? `/categories/${c.slug}` : `${ACTION}?category=${c.slug}`}
                        className="inline-flex h-8 items-center rounded-full border px-3 text-sm hover:bg-muted pointer-coarse:h-11 pointer-coarse:px-4"
                      >
                        {c.name[locale]}
                      </Link>
                    </li>
                  ))}
                </ul>
                {activeCount > 0 && (
                  <Link href={ACTION} className="mt-2 link-underline text-sm font-medium">
                    {t("clearAll")}
                  </Link>
                )}
              </ProductGridEmpty>
            }
          />

          <Pagination
            action={ACTION}
            filters={filters}
            page={page.page}
            totalPages={page.totalPages}
          />
        </div>
      </div>
    </FiltersProvider>
  );
}
