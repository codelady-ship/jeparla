import { Info } from "lucide-react";
import type { Metadata } from "next";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { CartView } from "@/components/cart/cart-view";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { alternates } from "@/i18n/alternates";
import { routing } from "@/i18n/routing";

/** A personal list: nothing to index, links are still followed. */
export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Cart" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: alternates(locale, "/cart"),
    robots: { index: false, follow: true },
  };
}

/**
 * The cart (#359): static heading and the honest note that nothing is paid or reserved; the
 * list itself renders on the client from localStorage (and the account when signed in).
 */
export default async function CartPage() {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const [t, m] = await Promise.all([
    getTranslations({ locale, namespace: "Cart" }),
    getMessages({ locale }),
  ]);
  return (
    <div className="container-page py-8 sm:py-12">
      <h1 className="mb-2 text-3xl sm:text-4xl">{t("title")}</h1>
      <p className="mb-6 max-w-2xl text-muted-foreground">{t("intro")}</p>
      <div className="mb-8 flex max-w-3xl gap-3 rounded-lg border bg-muted/50 p-4 text-sm">
        <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-text" />
        <div className="flex flex-col gap-1">
          <p className="font-semibold">{t("honestyTitle")}</p>
          <p className="text-muted-foreground">{t("honesty")}</p>
        </div>
      </div>
      <IntlProvider
        locale={locale}
        messages={{
          Common: m.Common,
          Errors: m.Errors,
          Saved: m.Saved,
          Cart: m.Cart,
          Product: {
            stock: m.Product.stock,
            aiImage: m.Product.aiImage,
            fashionBadge: m.Product.fashionBadge,
            metalLabel: m.Product.metalLabel,
          },
        }}
      >
        <CartView />
      </IntlProvider>
    </div>
  );
}
