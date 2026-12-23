import { getMessages, getTranslations } from "next-intl/server";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { SellerWizard } from "@/components/sell/seller-wizard";
import { wizardMessages, wizardOptions } from "@/components/sell/wizard-data";
import type { Locale } from "@/i18n/routing";

/**
 * The cabinet of a seller who has an account but no store yet (#533): the same application form as
 * /sell without the account step, with what was typed there in this browser.
 */
export async function StoreApplication({ locale }: { locale: Locale }) {
  const [t, messages, options] = await Promise.all([
    getTranslations("Sell.apply"),
    getMessages({ locale }),
    wizardOptions(locale),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("text")}</p>
      </div>
      <IntlProvider locale={locale} messages={wizardMessages(messages)}>
        <SellerWizard {...options} cabinet />
      </IntlProvider>
    </div>
  );
}
