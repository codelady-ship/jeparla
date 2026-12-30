import { Clock, FileCheck2, User } from "lucide-react";
import { StoreBranches } from "@/components/stores/store-branches";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { isVerified } from "@/components/product/product-card";
import { StoreJewelerServices } from "@/components/stores/jeweler-services";
import {
  StoreAddress,
  StoreHeader,
  StoreInstagram,
  StoreVisitCard,
} from "@/components/stores/store-header";
import { JsonLd } from "@/components/seo/json-ld";
import { ShareButton } from "@/components/share/share-button";
import { shareLabels } from "@/components/share/share-labels";
import { StoreFacts } from "@/components/stores/store-facts";
import { StoreKindBadge, StoreKindNote } from "@/components/stores/store-kind";
import { StoreSectionsSuspense } from "@/components/stores/store-sections";
import { SellerIdentity } from "@/components/stores/seller-identity";
import { hasDeclaredTerms, StoreTerms } from "@/components/stores/store-terms";
import { StoreVisit } from "@/components/stores/store-visit";
import { Badge } from "@/components/ui/badge";
import { alternates } from "@/i18n/alternates";
import { Link } from "@/i18n/navigation";
import { openGraph } from "@/lib/seo/open-graph";
import { routing, type Locale } from "@/i18n/routing";
import { SampleStorePage } from "@/components/samples/sample-store-page";
import type { SampleStore } from "@/types/sample";
import { api } from "@/lib/api";
import { preparedStores } from "@/lib/samples/server";
import { slugParams } from "@/lib/api/static-params";
import { mapHref } from "@/lib/geo/map-link";
import { formatOpeningHours } from "@/lib/opening-hours";
import { serviceLines } from "@/lib/stores/services";
import { breadcrumbs, jewelryStore } from "@/lib/seo/json-ld";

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
  const description = store.description[locale] || t("source");
  return {
    title: [store.name, store.city].filter(Boolean).join(", "),
    description,
    robots: { index: false, follow: false },
    openGraph: openGraph(locale, `/stores/${store.slug}`, {
      title: store.name,
      description,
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
    return <SampleStorePage store={sample} searchParams={searchParams} />;
  }
  const [t, tp, tv, tj, format, locale, share, facts, prepared] = await Promise.all([
    getTranslations("Stores"),
    getTranslations("Product"),
    getTranslations("Verified"),
    getTranslations("Stores.jeweler"),
    getFormatter(),
    getLocale(),
    shareLabels(),
    // The facts are extra: the store page still works when they cannot be loaded.
    api.getStoreFacts(slug).catch(() => null),
    preparedStores(),
  ]);
  // Products of the page it took over that it has not finished yet (#662).
  const waiting = prepared.find((s) => s.joined && s.slug === slug);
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
      <StoreHeader
        name={store.name}
        city={store.city}
        marks={
          <>
            {isVerified(store.verification) && <Badge variant="gold">{tp("verified")}</Badge>}
            <StoreKindBadge
              kind={store.sellerKind}
              materials={store.materials}
              metals={store.metals}
            />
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
              {t("productCount", { count: store.productCount + (waiting?.products.length ?? 0) })}
            </span>
          </>
        }
        visit={
          <StoreVisitCard storeName={store.name} phone={phone} whatsapp={store.whatsapp}>
            {store.branches?.length ? (
              <StoreBranches store={store} />
            ) : (
              <StoreAddress address={store.address} map={map} />
            )}
            {store.openingHours && (
              <div className="flex items-start gap-2 text-sm">
                <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
                <ul>
                  {formatOpeningHours(store.openingHours, locale).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
            {store.contactName && !store.branches?.length && (
              <p className="flex items-start gap-2 text-sm">
                <User aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
                <span className="min-w-0 break-words">
                  {t("branches.manager", { name: store.contactName })}
                </span>
              </p>
            )}
          </StoreVisitCard>
        }
      >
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
        {store.description[locale] && (
          <p className="max-w-xl text-sm leading-relaxed">{store.description[locale]}</p>
        )}
        <StoreKindNote kind={store.sellerKind} />
        {store.jewelerServices && (
          <StoreJewelerServices
            storeName={store.name}
            services={store.jewelerServices}
            className="mt-2 max-w-xl rounded-lg border p-4"
          />
        )}
        {store.instagram && <StoreInstagram handle={store.instagram} />}
        <ShareButton labels={share} title={store.name} className="mt-2 self-start" />
      </StoreHeader>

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

      <StoreSectionsSuspense
        slug={store.slug}
        waiting={waiting}
        storeName={store.name}
        searchParams={searchParams}
        loading={{ catalog: tp("loading"), posts: t("posts.loading") }}
      />
    </div>
  );
}
