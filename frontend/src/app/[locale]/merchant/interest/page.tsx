import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import {
  InterestPeriods,
  InterestTable,
  InterestTotals,
} from "@/components/interest/interest-panel";
import { StoreReplies } from "@/components/merchant/store-replies";
import { MerchantIntl, merchantMetadata } from "@/components/merchant/merchant-shell";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { USING_MOCK } from "@/lib/api";
import { ApiError } from "@/lib/api/http";
import { merchantContext } from "@/lib/merchant/server";
import { parseInterestDays } from "@/types/interest";

const ZERO = { favorites: 0, cartAdds: 0, contactClicks: 0, priceAlerts: 0 };

export const generateMetadata = () => merchantMetadata("interest");

type SP = PageProps<"/[locale]/merchant/interest">["searchParams"];

async function Interest({ searchParams }: { searchParams: SP }) {
  const days = parseInterestDays((await searchParams).days);
  const { api } = await merchantContext();
  const [t, data] = await Promise.all([
    getTranslations("Merchant.interest"),
    // No store yet (404 merchant.no_store): nothing to count, the empty state says so.
    api.interest(days).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) return { days, totals: ZERO, products: [] };
      throw e;
    }),
  ]);
  const active = data.products.filter(
    (p) => p.favorites + p.cartAdds + p.contactClicks + p.priceAlerts > 0,
  );
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("since", { days })}
          {USING_MOCK && active.length > 0 && <Badge variant="outline">{t("demoData")}</Badge>}
        </p>
        <InterestPeriods ns="Merchant.interest" path="/merchant/interest" days={days} />
      </div>
      <InterestTotals ns="Merchant.interest" totals={data.totals} />
      {active.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <InterestTable ns="Merchant.interest" rows={active} />
      )}
      <p className="text-xs text-muted-foreground">{t("privacy")}</p>
    </div>
  );
}

/** What buyers choose in the guided WhatsApp message and the store's ready replies (#361). */
async function Replies() {
  const { api } = await merchantContext();
  // Without a store there is nobody to write to; the rest of the page works without this part.
  const prompts = await api.contactPrompts().catch(() => []);
  return prompts.length === 0 ? null : (
    <MerchantIntl>
      <StoreReplies initial={prompts} />
    </MerchantIntl>
  );
}

function InterestSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-lg" />
    </div>
  );
}

/** Interest in the seller's own products (#359): counts by product, never buyer names. */
export default async function MerchantInterestPage({
  searchParams,
}: PageProps<"/[locale]/merchant/interest">) {
  const t = await getTranslations("Merchant.interest");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="max-w-2xl text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<InterestSkeleton />}>
        <Interest searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-72 rounded-lg" />}>
        <Replies />
      </Suspense>
    </div>
  );
}
