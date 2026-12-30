import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { ProductGrid } from "@/components/product/product-grid";
import { ShareButton } from "@/components/share/share-button";
import { shareLabels } from "@/components/share/share-labels";
import { OpeningHours } from "@/components/stores/opening-hours";
import {
  StoreAddress,
  StoreHeader,
  StoreInstagram,
  StoreVisitCard,
} from "@/components/stores/store-header";
import { StoreKindBadge, StoreKindNote } from "@/components/stores/store-kind";
import { StoreSectionsSuspense } from "@/components/stores/store-sections";
import type { Locale } from "@/i18n/routing";
import type { SearchParams } from "@/lib/catalog/filters";
import { mapHref } from "@/lib/geo/map-link";
import { asStoreSummary } from "@/lib/samples/catalog";
import { fromPost } from "@/lib/samples/item";
import type { SampleStore } from "@/types/sample";
import { SampleRequests } from "./sample-requests";

/**
 * A store page prepared before the store joins (#646): the page of a joined store without what only the store or a
 * check can say (check marks, facts, terms), and with one line that says where it comes from. No structured data.
 */
export async function SampleStorePage({
  store,
  searchParams,
  preview,
}: {
  store: SampleStore;
  searchParams: Promise<SearchParams>;
  /** In the admin panel, before the page is on the site: every product, leading to its preview. */
  preview?: { productHref: (ref: string) => string };
}) {
  const [t, ts, tp, locale, messages, share] = await Promise.all([
    getTranslations("Samples"),
    getTranslations("Stores"),
    getTranslations("Product"),
    getLocale() as Promise<Locale>,
    getMessages(),
    shareLabels(),
  ]);
  const card = asStoreSummary(store);
  return (
    <div className="container-page py-8 sm:py-12">
      <StoreHeader
        name={store.name}
        city={store.city}
        marks={
          <>
            <StoreKindBadge
              kind={store.sellerKind}
              materials={card.materials}
              metals={card.metals}
            />
            <span className="text-muted-foreground">
              {ts("productCount", { count: card.productCount })}
            </span>
          </>
        }
        visit={
          <StoreVisitCard storeName={store.name} phone={store.whatsapp} whatsapp={store.whatsapp}>
            {store.address && (
              <StoreAddress address={store.address} map={mapHref(null, store.address)} />
            )}
            {store.openingHours && <OpeningHours value={store.openingHours} locale={locale} />}
            {store.instagram && <StoreInstagram handle={store.instagram} />}
          </StoreVisitCard>
        }
      >
        {store.description[locale] && (
          <p className="max-w-xl text-sm leading-relaxed">{store.description[locale]}</p>
        )}
        <StoreKindNote kind={store.sellerKind} />
        {!preview && <ShareButton labels={share} title={store.name} className="mt-2 self-start" />}
      </StoreHeader>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {t(store.products.some(fromPost) ? "source" : "sourceOwn")}
        </p>
        {!preview && (
          <IntlProvider locale={locale} messages={{ Samples: messages.Samples }}>
            <SampleRequests slug={store.slug} />
          </IntlProvider>
        )}
      </div>

      {preview ? (
        <section aria-labelledby="sample-list" className="mt-8">
          <h2 id="sample-list" className="mb-5 text-2xl">
            {ts("products")}
          </h2>
          <ProductGrid
            products={store.products.map((product) => ({
              store,
              product,
              href: preview.productHref(product.ref),
            }))}
          />
        </section>
      ) : (
        <StoreSectionsSuspense
          slug={store.slug}
          storeName={store.name}
          sample={store}
          searchParams={searchParams}
          loading={{ catalog: tp("loading"), posts: ts("posts.loading") }}
        />
      )}
    </div>
  );
}
