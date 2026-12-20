import type { Metadata } from "next";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { FaqList } from "@/components/faq-list";
import { JsonLd } from "@/components/seo/json-ld";
import { StoreList } from "@/components/stores/store-list";
import { Skeleton } from "@/components/ui/skeleton";
import { alternates } from "@/i18n/alternates";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { api } from "@/lib/api";
import { breadcrumbs, faqPage, webPage } from "@/lib/seo/json-ld";
import { openGraph } from "@/lib/seo/open-graph";
import { offersService, REPAIR_PATH } from "@/lib/stores/services";

const FAQ_KEYS = ["contact", "price", "checked"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const [t, stores] = await Promise.all([
    getTranslations({ locale, namespace: "Stores.repairPage" }),
    api.listStores(),
  ]);
  return {
    title: t("title"),
    description: t("description"),
    alternates: alternates(locale, REPAIR_PATH),
    openGraph: openGraph(locale, REPAIR_PATH),
    // While no store repairs, the page says so and is not a search result, like an empty collection.
    ...(!stores.some((s) => offersService(s, "REPAIR")) && {
      robots: { index: false, follow: true },
    }),
  };
}

/** "Find a jeweler" (#401): the stores that say they repair jewelry, with the number to call. */
export default async function RepairPage({ searchParams }: PageProps<"/[locale]/repair">) {
  const [t, ts, tc, locale] = await Promise.all([
    getTranslations("Stores.repairPage"),
    getTranslations("Stores"),
    getTranslations("Collections"),
    getLocale(),
  ]);
  const faq = FAQ_KEYS.map((k) => ({ q: t(`faq.${k}.q`), a: t(`faq.${k}.a`) }));
  return (
    <div className="container-page py-8 sm:py-12">
      <JsonLd
        data={[
          webPage({ locale, path: REPAIR_PATH, name: t("title"), description: t("description") }),
          breadcrumbs([
            { name: ts("title"), path: `/${locale}/stores` },
            { name: t("title"), path: `/${locale}${REPAIR_PATH}` },
          ]),
          faqPage(faq),
        ]}
      />
      <nav aria-label={tc("breadcrumb")} className="mb-4 text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link
              href="/stores"
              className="inline-flex min-h-11 items-center hover:text-foreground sm:min-h-0"
            >
              {ts("title")}
            </Link>
          </li>
          <li aria-current="page" className="text-foreground before:mr-1 before:content-['/']">
            {t("crumb")}
          </li>
        </ol>
      </nav>
      <h1 className="mb-3 max-w-3xl text-3xl text-balance sm:text-4xl">{t("title")}</h1>
      <p className="mb-8 max-w-2xl text-muted-foreground">{t("intro")}</p>

      <Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
        <StoreList searchParams={searchParams} repairPage />
      </Suspense>

      <section aria-labelledby="repair-faq" className="mt-16 max-w-3xl">
        <h2 id="repair-faq" className="mb-4 text-2xl">
          {t("faqTitle")}
        </h2>
        <FaqList items={faq} />
      </section>
    </div>
  );
}
