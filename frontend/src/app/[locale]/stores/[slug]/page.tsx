import { AtSign, Clock, FileCheck2, MapPin, MessageCircle, Phone, User } from "lucide-react";
import { StoreBranches } from "@/components/stores/store-branches";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { isVerified } from "@/components/product/product-card";
import { ProductGridSkeleton } from "@/components/product/product-grid";
import { StoreJewelerServices } from "@/components/stores/jeweler-services";
import { StoreMonogram } from "@/components/stores/store-card";
import { JsonLd } from "@/components/seo/json-ld";
import { ShareButton } from "@/components/share/share-button";
import { shareLabels } from "@/components/share/share-labels";
import { StoreFacts } from "@/components/stores/store-facts";
import { StoreKindBadge, StoreKindNote } from "@/components/stores/store-kind";
import { StoreProducts } from "@/components/stores/store-products";
import { StorePosts, StorePostsSkeleton } from "@/components/stores/store-posts";
import { StoreTabs } from "@/components/stores/store-tabs";
import { SellerIdentity } from "@/components/stores/seller-identity";
import { hasDeclaredTerms, StoreTerms } from "@/components/stores/store-terms";
import { StoreVisit } from "@/components/stores/store-visit";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { alternates } from "@/i18n/alternates";
import { Link } from "@/i18n/navigation";
import { openGraph } from "@/lib/seo/open-graph";
import { routing, type Locale } from "@/i18n/routing";
import { SampleStorePage } from "@/components/samples/sample-store-page";
import { SampleWaiting } from "@/components/samples/sample-waiting";
import type { SampleProduct, SampleStore } from "@/types/sample";
import { api } from "@/lib/api";
import { slugParams } from "@/lib/api/static-params";
import { mapHref } from "@/lib/geo/map-link";
import { formatOpeningHours } from "@/lib/opening-hours";
import { instagramUrl } from "@/lib/merchant/posts";
import { serviceLines } from "@/lib/stores/services";
import { pickStoreTab, POSTS_PAGE_SIZE, postsPage } from "@/lib/stores/tabs";
import type { SearchParams } from "@/lib/catalog/filters";
import { breadcrumbs, jewelryStore } from "@/lib/seo/json-ld";
import { whatsappLink } from "@/lib/whatsapp";
import { cn } from "cn";

export async function generateStaticParams() {
  const stores = await api.listStores();
  return slugParams(stores.map((s) => s.slug));
}

const sampleStore = async (slug: string) =>
  (await api.listSampleStores()).find((s) => s.slug === slug) ?? null;

/** The page of a store that has not joined (#646) is never indexed. */
async function sampleMetadata(store: SampleStore, locale: Locale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "Samples" });
  const photo = store.products[0]?.images[0];
  return {
    title: `${store.name}: ${t("badge")}`,
    description: t("notice"),
    robots: { index: false, follow: false },
    openGraph: openGraph(locale, `/stores/${store.slug}`, {
      title: store.name,
      description: t("notice"),
      ...(photo && { images: [{ ...photo, alt: store.name }] }),
    }),
  };
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/stores/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const locale = await rootLocale();
  const store = await api.getStore(slug);
  if (!hasLocale(routing.locales, locale)) return {};
  if (!store) {
    // Resolved before the streamed body: an unknown store answers a real 404, not a soft 200.
    const sample = await sampleStore(slug);
    if (!sample) notFound();
    return sampleMetadata(sample, locale);
  }
  const t = await getTranslations({ locale, namespace: "Stores.og" });
  // The share image (#100) is drawn from the store preview: name, city, verified, count, photo.
  const image = {
    url: `/api/og/store/${encodeURIComponent(store.slug)}?locale=${locale}`,
    width: 1200,
    height: 630,
    alt: store.name,
  };
  return {
    title: `${store.name}, ${store.city}`,
    description: store.description[locale],
    alternates: alternates(locale, `/stores/${store.slug}`),
    openGraph: openGraph(locale, `/stores/${store.slug}`, {
      title: store.name,
      description: t("description", { city: store.city, count: store.productCount }),
      images: [image],
    }),
    twitter: { card: "summary_large_image", images: [image.url] },
  };
}

export default async function StorePage({
  params,
  searchParams,
}: PageProps<"/[locale]/stores/[slug]">) {
  const { slug } = await params;
  const store = await api.getStore(slug);
  if (!store) {
    const sample = await sampleStore(slug);
    if (!sample) notFound();
    return <SampleStorePage store={sample} />;
  }
  const [t, tp, tv, tj, format, locale, share, facts, waiting] = await Promise.all([
    getTranslations("Stores"),
    getTranslations("Product"),
    getTranslations("Verified"),
    getTranslations("Stores.jeweler"),
    getFormatter(),
    getLocale(),
    shareLabels(),
    // The facts are extra: the store page still works when they cannot be loaded.
    api.getStoreFacts(slug).catch(() => null),
    // Products of its sample page that the store has not finished yet (#662).
    api.listWaitingProducts(slug).catch(() => []),
  ]);
  // A store without a second phone is called on its WhatsApp number, so the link always works.
  const phone = store.phone || store.whatsapp;
  const map = mapHref(store.geo, store.address);
  const services = serviceLines(store.jewelerServices, tj, format);
  const checks = (["seller", "documents"] as const).filter(
    (k) => store.verification[k] === "VERIFIED",
  );

  return (
    <div className="container-page py-8 sm:py-12">
      <StoreVisit slug={store.slug} />
      <JsonLd
        data={[
          jewelryStore(store, locale, services),
          breadcrumbs([
            { name: t("title"), path: `/${locale}/stores` },
            { name: store.name, path: `/${locale}/stores/${store.slug}` },
          ]),
        ]}
      />
      <header className="flex flex-col gap-6 border-b pb-8 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-5">
          <StoreMonogram name={store.name} size="lg" />
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl sm:text-4xl">{store.name}</h1>
            <p className="flex items-center gap-1 text-muted-foreground">
              <MapPin aria-hidden className="size-4" />
              {store.city}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {isVerified(store.verification) && <Badge variant="gold">{tp("verified")}</Badge>}
              <StoreKindBadge kind={store.sellerKind} materials={store.materials} />
              {checks.length > 0 && !isVerified(store.verification) && (
                <span className="text-muted-foreground">{t("sellerVerified")}</span>
              )}
              {checks.length > 0 && (
                <Link
                  href="/verified"
                  prefetch={false}
                  className="touch-target relative link-underline text-muted-foreground"
                >
                  {tv("title")}
                </Link>
              )}
              <span className="text-muted-foreground">
                {t("productCount", { count: store.productCount + waiting.length })}
              </span>
            </div>
            {store.codeAcceptedOn && (
              <p className="flex items-center gap-1 text-sm text-muted-foreground">
                <FileCheck2 aria-hidden className="size-4" />
                <Link href="/verified#code" prefetch={false} className="link-underline">
                  {t("codeAccepted", {
                    date: new Intl.DateTimeFormat(locale, {
                      dateStyle: "long",
                      timeZone: "UTC",
                    }).format(new Date(`${store.codeAcceptedOn}T00:00:00Z`)),
                  })}
                </Link>
              </p>
            )}
            <p className="max-w-xl text-sm leading-relaxed">{store.description[locale]}</p>
            <StoreKindNote kind={store.sellerKind} />
            {store.jewelerServices && (
              <StoreJewelerServices
                storeName={store.name}
                services={store.jewelerServices}
                className="mt-2 max-w-xl rounded-lg border p-4"
              />
            )}
            {store.instagram && (
              <a
                href={instagramUrl(store.instagram)}
                target="_blank"
                rel="noopener noreferrer"
                className="touch-target relative flex items-center gap-1 self-start link-underline text-sm"
              >
                <AtSign aria-hidden className="size-4 text-gold-text" />
                {t("instagram", { handle: store.instagram })}
                <span className="sr-only"> {t("instagramNewTab")}</span>
              </a>
            )}
            <ShareButton labels={share} title={store.name} className="mt-2 self-start" />
          </div>
        </div>

        <section
          aria-labelledby="visit"
          className="flex w-full flex-col gap-3 rounded-lg border p-4 lg:max-w-sm"
        >
          <h2 id="visit" className="text-xl">
            {t("visit")}
          </h2>
          {store.branches?.length ? (
            <StoreBranches store={store} />
          ) : (
            <p className="flex items-start gap-2 text-sm">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
              <span>
                {store.address}
                {map && (
                  <>
                    <br />
                    <a
                      href={map}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-underline font-medium"
                    >
                      {t("openMap")}
                    </a>
                  </>
                )}
              </span>
            </p>
          )}
          <div className="flex items-start gap-2 text-sm">
            <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
            <ul>
              {formatOpeningHours(store.openingHours, locale).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          {store.contactName && !store.branches?.length && (
            <p className="flex items-start gap-2 text-sm">
              <User aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
              <span className="min-w-0 break-words">
                {t("branches.manager", { name: store.contactName })}
              </span>
            </p>
          )}
          <p className="flex items-center gap-2 text-sm">
            <Phone aria-hidden className="size-4 shrink-0 text-gold-text" />
            <a href={`tel:${phone}`} className="touch-target relative link-underline tabular-nums">
              {phone}
            </a>
          </p>
          <a
            href={whatsappLink(store.whatsapp, t("whatsappMessage", { store: store.name }))}
            target="_blank"
            rel="noopener noreferrer"
            data-keep-clear=""
            className={cn(buttonVariants({ variant: "gold" }), "mt-1 h-10 pointer-coarse:h-11")}
          >
            <MessageCircle aria-hidden />
            {t("whatsapp")}
          </a>
        </section>
      </header>

      {facts && (
        <div className="mt-8">
          <StoreFacts facts={facts} />
        </div>
      )}

      {hasDeclaredTerms(store) && (
        <div className="mt-8">
          <StoreTerms store={store} />
        </div>
      )}

      {store.seller && (
        <div className="mt-8">
          <SellerIdentity seller={store.seller} />
        </div>
      )}

      <Suspense fallback={<SectionsSkeleton label={tp("loading")} />}>
        <StoreSections
          slug={store.slug}
          storeName={store.name}
          productCount={store.productCount}
          waiting={waiting}
          searchParams={searchParams}
          loading={{ catalog: tp("loading"), posts: t("posts.loading") }}
        />
      </Suspense>
    </div>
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
async function StoreSections({
  slug,
  storeName,
  productCount,
  waiting,
  searchParams,
  loading,
}: {
  slug: string;
  storeName: string;
  productCount: number;
  waiting: SampleProduct[];
  searchParams: Promise<SearchParams>;
  loading: { catalog: string; posts: string };
}) {
  const [sp, t] = await Promise.all([searchParams, getTranslations("Stores")]);
  // A search or a filter answers from the real products only.
  const showWaiting = waiting.length > 0 && !sp.q && !sp.category && !sp.page;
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
            {(productCount > 0 || !showWaiting) && (
              <Suspense fallback={<ProductGridSkeleton label={loading.catalog} />}>
                <StoreProducts slug={slug} searchParams={searchParams} />
              </Suspense>
            )}
            {showWaiting && <SampleWaiting products={waiting} />}
          </section>
        ),
        posts: (
          <section aria-labelledby="store-posts">
            <h2 id="store-posts" className="sr-only">
              {t("tabs.posts")}
            </h2>
            <Suspense fallback={<StorePostsSkeleton label={loading.posts} />}>
              <StorePostsPanel slug={slug} storeName={storeName} page={postsPage(sp)} />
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
}: {
  slug: string;
  storeName: string;
  page: number;
}) {
  const posts = await api
    .listStorePosts(slug, { page, size: POSTS_PAGE_SIZE })
    .then((p) => p ?? { content: [], page, size: POSTS_PAGE_SIZE, totalElements: 0, totalPages: 0 })
    .catch(() => "error" as const);
  return <StorePosts slug={slug} storeName={storeName} posts={posts} />;
}
