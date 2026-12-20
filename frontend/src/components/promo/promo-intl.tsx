import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { routing } from "@/i18n/routing";

/** The promo code forms (#399) read only their own texts. */
export async function PromoIntl({ children }: { children: ReactNode }) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const m = await getMessages({ locale });
  return (
    <IntlProvider locale={locale} messages={{ Promo: m.Promo }}>
      {children}
    </IntlProvider>
  );
}
