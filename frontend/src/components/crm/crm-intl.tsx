import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { routing } from "@/i18n/routing";

/** The forms of the store's books (#362) read their own texts and the shared send errors. */
export async function CrmIntl({ children }: { children: ReactNode }) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const m = await getMessages({ locale });
  return (
    <IntlProvider locale={locale} messages={{ Crm: m.Crm, Promo: { errors: m.Promo.errors } }}>
      {children}
    </IntlProvider>
  );
}
