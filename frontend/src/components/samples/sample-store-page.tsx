import { AtSign, MapPin } from "lucide-react";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { StoreMonogram } from "@/components/stores/store-card";
import { StoreKindBadge } from "@/components/stores/store-kind";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/routing";
import type { SampleStore } from "@/types/sample";
import { SampleNotice } from "./sample-notice";
import { SampleProductCard } from "./sample-product-card";
import { SampleRequests } from "./sample-requests";

/**
 * A store page prepared before the store joins (#646): no check marks, no structured data, and the store's Instagram
 * where a real store has its WhatsApp button.
 */
export async function SampleStorePage({
  store,
  preview = false,
}: {
  store: SampleStore;
  /** In the admin panel: without the requests of the public page. */
  preview?: boolean;
}) {
  const [t, ts, locale, messages] = await Promise.all([
    getTranslations("Samples"),
    getTranslations("Stores"),
    getLocale() as Promise<Locale>,
    getMessages(),
  ]);
  const place = [store.city, store.address].filter(Boolean).join(", ");
  return (
    <div className="container-page flex flex-col gap-8 py-8 sm:py-12">
      <header className="flex flex-col gap-6 border-b pb-8">
        <SampleNotice />
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-5">
            <StoreMonogram name={store.name} size="lg" />
            <div className="flex min-w-0 flex-col gap-2">
              <h1 className="text-3xl break-words sm:text-4xl">{store.name}</h1>
              {place && (
                <p className="flex items-start gap-1 text-muted-foreground">
                  <MapPin aria-hidden className="mt-1 size-4 shrink-0" />
                  {place}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="secondary">{t("badge")}</Badge>
                <StoreKindBadge kind={store.sellerKind} />
                <span className="text-muted-foreground">
                  {ts("productCount", { count: store.products.length })}
                </span>
              </div>
              {store.description[locale] && (
                <p className="max-w-xl leading-relaxed">{store.description[locale]}</p>
              )}
            </div>
          </div>
          <a
            href={store.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ size: "lg", className: "h-11 self-start px-5" })}
          >
            <AtSign aria-hidden />
            {t("instagram")}
          </a>
        </div>
        {!preview && (
          <IntlProvider locale={locale} messages={{ Samples: messages.Samples }}>
            <SampleRequests slug={store.slug} />
          </IntlProvider>
        )}
      </header>
      <section aria-labelledby="sample-list" className="flex flex-col gap-5">
        <h2 id="sample-list" className="text-2xl">
          {ts("products")}
        </h2>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 md:grid-cols-3 lg:grid-cols-4">
          {store.products.map((p) => (
            <li key={p.ref} className="flex">
              <SampleProductCard product={p} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
