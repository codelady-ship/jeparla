import { getLocale, getTranslations } from "next-intl/server";
import { dayLabel } from "@/lib/merchant/smart-pricing";
import { formatDecimal, formatGrams, formatPrice } from "@/lib/money";
import type { PricingExample } from "@/types/smart-pricing";

/**
 * How the price follows the metal (#360), in plain words and with one example the backend
 * computed from today's metal price. Without a quote the example is left out, never invented.
 */
export async function PricingExplainer({ example }: { example: PricingExample | null }) {
  const [t, tm, locale] = await Promise.all([
    getTranslations("Merchant.smartPricing.how"),
    getTranslations("Product.metal"),
    getLocale(),
  ]);
  const money = (m: { amount: string }) => formatPrice(m.amount, locale);
  const percent = example ? formatDecimal(example.markupPercent, locale) : "";
  return (
    <section
      aria-labelledby="pricing-how"
      className="grid gap-6 rounded-lg border bg-card p-4 sm:p-5 lg:grid-cols-2"
    >
      <div className="flex flex-col gap-3">
        <h2 id="pricing-how" className="text-2xl">
          {t("title")}
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          <li>{t("market")}</li>
          <li>{t("limits")}</li>
          <li>{t("discount")}</li>
          <li>{t("fashion")}</li>
        </ul>
      </div>
      {example ? (
        <div className="flex flex-col gap-2 rounded-lg bg-muted p-4 text-sm">
          <h3 className="font-sans text-base font-semibold">{t("example.title")}</h3>
          <p>
            {t("example.piece", {
              weight: formatGrams(example.weightGrams, locale),
              metal: tm(example.metal),
              fineness: example.fineness,
            })}
          </p>
          <dl className="flex flex-col">
            {[
              [t("example.gram"), money(example.gramPrice)],
              [t("example.metalValue"), money(example.metalValue)],
              [t("example.markup", { percent }), money(example.markup)],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 border-b py-1.5">
                <dt>{label}</dt>
                <dd className="shrink-0 tabular-nums">{value}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 py-2 font-semibold">
              <dt>{t("example.price")}</dt>
              <dd className="shrink-0 tabular-nums">{money(example.price)}</dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            {t("example.source", { date: dayLabel(example.quoteDate) })}
          </p>
        </div>
      ) : (
        <p className="self-start rounded-lg bg-muted p-4 text-sm">{t("example.none")}</p>
      )}
    </section>
  );
}
