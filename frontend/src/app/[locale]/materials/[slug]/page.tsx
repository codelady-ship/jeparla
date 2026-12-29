import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { CatalogSuspense } from "@/components/catalog/catalog-suspense";
import { JsonLd } from "@/components/seo/json-ld";
import { ShareButton } from "@/components/share/share-button";
import { shareLabels } from "@/components/share/share-labels";
import { alternates } from "@/i18n/alternates";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { api } from "@/lib/api";
import { slugParams } from "@/lib/api/static-params";
import {
  materialCount,
  materialPage,
  materialPagesWithProducts,
  type MaterialPage as Material,
} from "@/lib/catalog/material-pages";
import { countSampleMaterials } from "@/lib/samples/catalog";
import { preparedStores } from "@/lib/samples/server";
import { breadcrumbs } from "@/lib/seo/json-ld";
import { openGraph } from "@/lib/seo/open-graph";

export async function generateStaticParams() {
  // A build against an API without materials yet still succeeds; the pages then render on demand.
  const counts = await api.listMaterials().catch(() => []);
  return slugParams(materialPagesWithProducts(counts).map((p) => p.slug));
}

/** The material of the address; one that no product is made of is a real 404. */
async function read(slug: string) {
  const page = materialPage(slug);
  if (!page) notFound();
  const [counts, prepared] = await Promise.all([api.listMaterials(), preparedStores()]);
  if (materialCount(page, countSampleMaterials(counts, prepared)) === 0) notFound();
  return { page, listed: materialCount(page, counts) };
}

const nameKey = (p: Material) =>
  p.metal ? (`metal.${p.metal}` as const) : (`material.${p.material}` as const);

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/materials/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const locale = await rootLocale();
  // Resolved before the streamed body: an empty material answers a real 404, not a soft 200.
  const { page, listed } = await read(slug);
  if (!hasLocale(routing.locales, locale)) return {};
  const [t, tp] = await Promise.all([
    getTranslations({ locale, namespace: "Materials" }),
    getTranslations({ locale, namespace: "Product" }),
  ]);
  const name = tp(nameKey(page));
  return {
    title: t(page.metal ? "titlePrecious" : "title", { name }),
    description: t(`description.${page.group}`, { name }),
    alternates: alternates(locale, `/materials/${slug}`),
    openGraph: openGraph(locale, `/materials/${slug}`),
    // Only products prepared for stores that have not joined: not a search result, like their own pages.
    ...(listed === 0 && { robots: { index: false, follow: true } }),
  };
}

/** The products of one metal or bijouterie material (#640) with the usual catalog filters. */
export default async function MaterialPage({
  params,
  searchParams,
}: PageProps<"/[locale]/materials/[slug]">) {
  const { slug } = await params;
  const [t, tc, tp, tCatalog, locale, share, { page }] = await Promise.all([
    getTranslations("Materials"),
    getTranslations("Categories"),
    getTranslations("Product"),
    getTranslations("Catalog"),
    getLocale(),
    shareLabels(),
    read(slug),
  ]);
  const name = tp(nameKey(page));
  return (
    <div className="container-page py-8 sm:py-12">
      <JsonLd
        data={[
          breadcrumbs([
            { name: tc("title"), path: `/${locale}/categories` },
            { name, path: `/${locale}/materials/${slug}` },
          ]),
        ]}
      />
      <nav aria-label={tc("breadcrumb")} className="mb-4 text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link href="/categories" prefetch={false} className="hover:text-foreground">
              {tc("title")}
            </Link>
          </li>
          <li aria-current="page" className="text-foreground before:mr-1 before:content-['/']">
            {name}
          </li>
        </ol>
      </nav>
      <div className="mb-2 flex items-start justify-between gap-4">
        <h1 className="min-w-0 text-3xl sm:text-4xl">{name}</h1>
        <ShareButton labels={share} title={name} className="shrink-0" />
      </div>
      <p className="mb-6 max-w-2xl text-muted-foreground">
        {t(`description.${page.group}`, { name })}
      </p>
      <CatalogSuspense
        loadingLabel={tCatalog("loading")}
        searchParams={searchParams}
        action={`/materials/${slug}`}
        madeOf={page.metal ? { metal: page.metal } : { material: [page.material] }}
        listName={name}
      />
    </div>
  );
}
