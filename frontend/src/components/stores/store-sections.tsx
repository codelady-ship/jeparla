import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ProductGridSkeleton } from "@/components/product/product-grid";
import { StorePosts, StorePostsSkeleton } from "@/components/stores/store-posts";
import { StoreProducts } from "@/components/stores/store-products";
import { StoreTabs } from "@/components/stores/store-tabs";
import { api } from "@/lib/api";
import type { SearchParams } from "@/lib/catalog/filters";
import { pickStoreTab, POSTS_PAGE_SIZE, postsPage } from "@/lib/stores/tabs";
import type { SampleStore } from "@/types/sample";

type Props = {
  slug: string;
  storeName: string;
  searchParams: Promise<SearchParams>;
  loading: { catalog: string; posts: string };
  /** A page prepared before its store joined (#646): its products, and no posts. */
  sample?: SampleStore;
  /** What a joined store has not finished of such a page (#662): shown after its own products. */
  waiting?: SampleStore;
};

/** `StoreSections` behind its own skeleton: it reads the search params. */
export function StoreSectionsSuspense(props: Props) {
  return (
    <Suspense fallback={<SectionsSkeleton label={props.loading.catalog} />}>
      <StoreSections {...props} />
    </Suspense>
  );
}

function SectionsSkeleton({ label }: { label: string }) {
  return (
    <div className="mt-10 flex flex-col gap-6">
      <div className="h-12 border-b" />
      <ProductGridSkeleton label={label} />
    </div>
  );
}

/**
 * "Kataloqumuz" and "Paylaşımlarımız" (#349): the product catalog and the store's posts as
 * tabs. Both panels are always rendered, each in its own Suspense boundary, so the catalog
 * (the default tab, and what crawlers read at the canonical URL) streams on its own: a slow or
 * failing posts API never delays it or takes it down. Only the search params are awaited here.
 */
async function StoreSections({ slug, storeName, searchParams, loading, sample, waiting }: Props) {
  const [sp, t] = await Promise.all([searchParams, getTranslations("Stores")]);
  return (
    <StoreTabs
      slug={slug}
      initial={pickStoreTab(sp)}
      labels={{ label: t("tabs.label"), posts: t("tabs.posts"), catalog: t("tabs.catalog") }}
      panels={{
        catalog: (
          <section aria-labelledby="store-products">
            <h2 id="store-products" className="sr-only">
              {t("tabs.catalog")}
            </h2>
            <Suspense fallback={<ProductGridSkeleton label={loading.catalog} />}>
              <StoreProducts
                slug={slug}
                sample={sample}
                waiting={waiting}
                searchParams={searchParams}
              />
            </Suspense>
          </section>
        ),
        posts: (
          <section aria-labelledby="store-posts">
            <h2 id="store-posts" className="sr-only">
              {t("tabs.posts")}
            </h2>
            <Suspense fallback={<StorePostsSkeleton label={loading.posts} />}>
              <StorePostsPanel
                slug={slug}
                storeName={storeName}
                page={postsPage(sp)}
                joined={!sample}
              />
            </Suspense>
          </section>
        ),
      }}
    />
  );
}

/** The posts are extra: when they cannot be loaded, the panel says so and the catalog is untouched. */
async function StorePostsPanel({
  slug,
  storeName,
  page,
  joined,
}: {
  slug: string;
  storeName: string;
  page: number;
  joined: boolean;
}) {
  const none = { content: [], page, size: POSTS_PAGE_SIZE, totalElements: 0, totalPages: 0 };
  const posts = joined
    ? await api
        .listStorePosts(slug, { page, size: POSTS_PAGE_SIZE })
        .then((p) => p ?? none)
        .catch(() => "error" as const)
    : none;
  return <StorePosts slug={slug} storeName={storeName} posts={posts} />;
}
