import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { merchantMetadata } from "@/components/merchant/merchant-shell";
import { PromoIntl } from "@/components/promo/promo-intl";
import { StorePromoForms } from "@/components/promo/store-promo";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/http";
import { merchantPromo } from "@/lib/api/promo";
import { merchantContext } from "@/lib/merchant/server";

export const generateMetadata = () => merchantMetadata("promo");

async function Promo() {
  await merchantContext();
  const [t, format, promo] = await Promise.all([
    getTranslations("Promo.store"),
    getFormatter(),
    merchantPromo().catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }),
  ]);
  if (!promo)
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        {t("noStore")}
      </p>
    );
  const day = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Baku",
    });
  return (
    <div className="flex flex-col gap-8">
      <PromoIntl>
        <StorePromoForms promo={promo} />
      </PromoIntl>
      <section aria-labelledby="uses" className="flex flex-col gap-3">
        <h2 id="uses" className="text-xl">
          {t("uses")}
        </h2>
        {promo.uses.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            {t("noUses")}
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {promo.uses.map((u) => (
              <li key={u.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 p-4 text-sm">
                <div>
                  <p className="font-mono font-medium">{u.code}</p>
                  {u.influencerCode && (
                    <p className="text-muted-foreground">
                      {t("viaInfluencer", { code: u.influencerCode })}
                    </p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p>{t("useLine", { percent: u.percent, date: day(u.storeConfirmedAt) })}</p>
                  <p className="text-muted-foreground">
                    {u.customerConfirmedAt ? t("customerYes") : t("customerNo")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Promo codes in the seller's own store (#399); the customer is never named here. */
export default async function MerchantPromoPage() {
  const t = await getTranslations("Promo.store");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="max-w-2xl text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-72 rounded-lg" />}>
        <Promo />
      </Suspense>
    </div>
  );
}
