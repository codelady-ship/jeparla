import { ListChecks } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { bakuDay, daysLeft, ENDING_SOON_DAYS, PRODUCT_GOAL } from "@/lib/store-plan";
import type { MerchantStore } from "@/types/merchant";
import { MerchantIntl } from "./merchant-shell";
import { PlanRequest } from "./plan-request";

/**
 * The store's plan and the day it ends, and how many of the 30 best-selling products are in
 * the cabinet (#397). Both are facts: the number is advice, not a limit, and an ended period
 * says that nothing changed.
 */
export async function PlanCard({
  store,
  products,
  locale,
}: {
  store: MerchantStore;
  /** Products in the cabinet except hidden ones; drafts count. */
  products: number;
  locale: Locale;
}) {
  const t = await getTranslations("Merchant.plan");
  const { plan, planEndsOn } = store;
  const left = planEndsOn ? daysLeft(planEndsOn, bakuDay(new Date())) : 0;
  const date =
    planEndsOn &&
    new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
      new Date(`${planEndsOn}T00:00:00Z`),
    );
  const premium = plan === "PREMIUM";
  const canAsk = store.status !== "BLOCKED" && (!premium || left <= ENDING_SOON_DAYS);
  const reached = products >= PRODUCT_GOAL;

  return (
    <div className="grid overflow-hidden rounded-lg border bg-card lg:grid-cols-2">
      {plan && date && (
        <section aria-labelledby="plan" className="flex flex-col gap-3 p-5">
          <div className="flex items-center gap-2">
            <h2 id="plan" className="text-xl">
              {t("title")}
            </h2>
            <Badge variant={premium ? "gold" : "secondary"}>{t(`name.${plan}`)}</Badge>
          </div>
          <p className="text-sm">
            {left < 0 ? t("ended", { date }) : t(`until.${plan}`, { date })}
          </p>
          {(canAsk || store.planRequestedAt) && (
            <MerchantIntl>
              <PlanRequest requested={Boolean(store.planRequestedAt)} renew={premium} />
            </MerchantIntl>
          )}
        </section>
      )}
      <section
        aria-labelledby="goal"
        className="flex flex-col gap-3 border-t p-5 lg:border-t-0 lg:border-l"
      >
        <h2 id="goal" className="flex items-center gap-2 text-xl">
          <ListChecks aria-hidden className="size-5 text-gold-text" />
          {t("goalTitle", { goal: PRODUCT_GOAL })}
        </h2>
        <p className="text-sm text-muted-foreground">{reached ? t("goalDone") : t("goalText")}</p>
        <div
          role="progressbar"
          aria-label={t("goalTitle", { goal: PRODUCT_GOAL })}
          aria-valuemin={0}
          aria-valuemax={PRODUCT_GOAL}
          aria-valuenow={Math.min(products, PRODUCT_GOAL)}
          aria-valuetext={t("goalCount", { count: products, goal: PRODUCT_GOAL })}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full origin-left bg-gold"
            style={{ transform: `scaleX(${Math.min(products / PRODUCT_GOAL, 1)})` }}
          />
        </div>
        <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
          <span className="font-medium tabular-nums">
            {t("goalCount", { count: products, goal: PRODUCT_GOAL })}
          </span>
          {!reached && products > 0 && (
            <Link href="/merchant/import" className="link-underline">
              {t("bulk")}
            </Link>
          )}
        </p>
      </section>
    </div>
  );
}
