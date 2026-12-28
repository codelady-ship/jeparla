import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { SampleProductPage } from "@/components/samples/sample-product-page";
import { ProductDetails } from "@/components/pdp/product-details";
import { alternates } from "@/i18n/alternates";
import { openGraph } from "@/lib/seo/open-graph";
import { routing, type Locale } from "@/i18n/routing";
import { api } from "@/lib/api";
import { slugParams } from "@/lib/api/static-params";
import { findSample, type SampleItem } from "@/lib/samples/catalog";

// Known products are prerendered; new ones render on first request.
export async function generateStaticParams() {
  const page = await api.listProducts({ size: 96 });
  return slugParams(page.content.map((p) => p.slug));
}

const prepared = async (slug: string) => findSample(await api.listSampleStores(), slug);

/** A product of a store that has not joined (#646) is never indexed. */
async function sampleMetadata({ store, product }: SampleItem, slug: string, locale: Locale) {
  const t = await getTranslations({ locale, namespace: "Samples" });
  const name = product.name[locale];
  const [photo] = product.images;
  return {
    title: `${name}, ${store.name}`,
    description: product.description[locale] || t("source"),
    robots: { index: false, follow: false },
    openGraph: openGraph(locale, `/products/${slug}`, {
      title: name,
      ...(photo && { images: [{ ...photo, alt: name }] }),
    }),
  } satisfies Metadata;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const locale = await rootLocale();
  const p = await api.getProduct(slug);
  // The page streams (cacheComponents), so a notFound() in the page body can come after a 200
  // was sent. Metadata is resolved before the response for crawlers: they get a real 404.
  const sample = p ? null : await prepared(slug);
  if (!p && !sample) notFound();
  if (!hasLocale(routing.locales, locale)) return {};
  if (!p) return sampleMetadata(sample!, slug, locale);
  const name = p.name[locale];
  return {
    title: name,
    description: p.description[locale],
    alternates: alternates(locale, `/products/${p.slug}`),
    openGraph: openGraph(locale, `/products/${p.slug}`, {
      title: name,
      ...(p.images[0] && { images: [{ url: p.images[0].url, alt: p.images[0].alt[locale] }] }),
    }),
  };
}

export default async function ProductPage({ params }: PageProps<"/[locale]/products/[slug]">) {
  const { slug } = await params;
  const product = await api.getProduct(slug);
  if (!product) {
    const sample = await prepared(slug);
    if (!sample) notFound();
    return <SampleProductPage item={sample} />;
  }
  const store = await api.getStore(product.store.slug);
  return <ProductDetails product={product} store={store} />;
}
