import type { Metadata } from "next";
import { locale as rootLocale } from "next/root-params";
import { cacheLife } from "next/cache";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { SellerLanding } from "@/components/sell/seller-landing";
import { SellerWizard } from "@/components/sell/seller-wizard";
import { wizardMessages } from "@/components/sell/wizard-data";
import { Skeleton } from "@/components/ui/skeleton";
import { alternates } from "@/i18n/alternates";
import { openGraph } from "@/lib/seo/open-graph";
import { routing } from "@/i18n/routing";
import { api, USING_MOCK } from "@/lib/api";
import type { ModelChoice } from "@/types/ai";

export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Sell" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: alternates(locale, "/sell"),
    openGraph: openGraph(locale, "/sell"),
  };
}

/**
 * The model library (#582), empty when it cannot be read. That answer is kept for a minute only: a
 * build next to an older or stopped API must not leave the page without models.
 */
async function modelLibrary(): Promise<ModelChoice[]> {
  "use cache";
  try {
    const models = await api.listAiModels();
    cacheLife("catalog");
    return models;
  } catch {
    cacheLife({ stale: 60, revalidate: 60, expire: 86_400 });
    return [];
  }
}

export default async function SellPage() {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const [t, tl, m, stores, models] = await Promise.all([
    getTranslations({ locale, namespace: "Sell" }),
    getTranslations({ locale, namespace: "SellLanding" }),
    getMessages({ locale }),
    // The sample store link only exists while the site shows invented demo data.
    USING_MOCK ? api.listStores() : Promise.resolve([]),
    modelLibrary(),
  ]);

  return (
    <div className="container-page flex flex-col gap-16 py-8 sm:py-12">
      <SellerLanding locale={locale} demoStore={stores[0]?.slug ?? null} />
      <section
        id="start"
        aria-labelledby="start-title"
        className="mx-auto flex w-full max-w-3xl scroll-mt-24 flex-col gap-8 has-data-models:max-w-6xl"
      >
        <div className="flex flex-col gap-2">
          <h2 id="start-title" className="text-3xl sm:text-4xl">
            {tl("wizardTitle")}
          </h2>
          <p className="max-w-2xl text-muted-foreground">{t("intro")}</p>
        </div>
        <IntlProvider locale={locale} messages={wizardMessages(m)}>
          {/* The wizard reads ?step=, so it renders on the client inside Suspense. */}
          <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
            <SellerWizard models={models} />
          </Suspense>
        </IntlProvider>
      </section>
    </div>
  );
}
