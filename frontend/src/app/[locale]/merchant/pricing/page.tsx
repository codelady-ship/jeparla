import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { MerchantIntl, merchantMetadata } from "@/components/merchant/merchant-shell";
import { PricingExplainer } from "@/components/merchant/pricing/pricing-explainer";
import { PricingManager } from "@/components/merchant/pricing/pricing-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { bakuDay } from "@/lib/store-plan";
import { merchantContext } from "@/lib/merchant/server";

export const generateMetadata = () => merchantMetadata("pricing");

type SP = PageProps<"/[locale]/merchant/pricing">["searchParams"];

async function Pricing({ searchParams }: { searchParams: SP }) {
  const [{ api }, sp] = await Promise.all([merchantContext(), searchParams]);
  const [rows, campaigns, holidays, example, t] = await Promise.all([
    api.products(),
    api.campaigns(),
    api.holidays(),
    // No metal price yet (409): the explanation says so instead of showing a number.
    api.pricingExample().catch(() => null),
    getTranslations("Merchant.dashboard"),
  ]);
  const product = Number(sp.product);
  return (
    <div className="flex flex-col gap-8">
      <PricingExplainer example={example} />
      {rows.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-14 text-center">
          <h2 className="text-2xl">{t("emptyTitle")}</h2>
          <p className="max-w-md text-muted-foreground">{t("emptyText")}</p>
        </section>
      ) : (
        <MerchantIntl>
          <PricingManager
            rows={rows}
            campaigns={campaigns}
            holidays={holidays}
            today={bakuDay(new Date())}
            initialProduct={Number.isInteger(product) ? product : null}
            initialHoliday={Number(sp.holiday) || null}
          />
        </MerchantIntl>
      )}
    </div>
  );
}

function PricingSkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true">
      <Skeleton className="h-72 rounded-lg" />
      <Skeleton className="h-80 rounded-lg" />
    </div>
  );
}

/** Smart Pricing (#360): percentage over the metal price, price limits and daily discounts. */
export default async function MerchantPricingPage({
  searchParams,
}: PageProps<"/[locale]/merchant/pricing">) {
  const t = await getTranslations("Merchant.smartPricing");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="max-w-2xl text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<PricingSkeleton />}>
        <Pricing searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
