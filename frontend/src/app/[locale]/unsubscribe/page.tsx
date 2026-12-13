import type { Metadata } from "next";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { UnsubscribeView } from "@/components/price-alerts/unsubscribe-view";
import { alternates } from "@/i18n/alternates";
import { routing } from "@/i18n/routing";

/** Opened from an e-mail with a token: nothing to index, the token never leaves in a Referer. */
export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Unsubscribe" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: alternates(locale, "/unsubscribe"),
    robots: { index: false, follow: true },
    referrer: "no-referrer",
  };
}

/**
 * One-click unsubscribe from price and store e-mails (#365): /{locale}/unsubscribe#token=...
 * (backend NotificationService). The page is static; the token stays in the browser
 * (fragment) and is posted to the API, which turns the e-mails off without signing in.
 */
export default async function UnsubscribePage() {
  const t = await getTranslations("Unsubscribe");
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-10 sm:py-16">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description")}</p>
      </div>
      <div className="rounded-lg border bg-card p-5 sm:p-6">
        <UnsubscribeView
          texts={{
            working: t("working"),
            done: t("done"),
            invalid: t("invalid"),
            error: t("error"),
            retry: t("retry"),
            settings: t("settings"),
            home: t("home"),
          }}
        />
      </div>
    </div>
  );
}
