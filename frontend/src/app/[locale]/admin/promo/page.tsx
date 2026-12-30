import { ChevronLeft, ChevronRight } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { AdminPage, first } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { Influencers } from "@/components/promo/influencers";
import { PromoIntl } from "@/components/promo/promo-intl";
import { ReleasePhone } from "@/components/promo/release-phone";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { adminContext } from "@/lib/admin/server";
import { adminPromo } from "@/lib/api/promo";
import { cn } from "cn";

export const generateMetadata = () => adminMetadata("promo");

const COUNTS = ["confirmed", "storeOnly", "customerOnly", "viaInfluencer", "contacts"] as const;
const empty = "rounded-lg border border-dashed p-6 text-sm text-muted-foreground";
const scroll = "-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0";

type SP = PageProps<"/[locale]/admin/promo">["searchParams"];

async function Promo({ searchParams }: { searchParams: SP }) {
  await adminContext();
  const raw = Number(first((await searchParams).page));
  const page = Number.isInteger(raw) && raw > 0 ? raw : 0;
  const [t, source, format, { report, influencers, uses }] = await Promise.all([
    getTranslations("Promo.admin"),
    getTranslations("Merchant.share.sources"),
    getFormatter(),
    adminPromo(page),
  ]);
  const day = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Baku",
    });
  const side = (at: string | null) => (at ? day(at) : t("notYet"));
  const pager = cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11");

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="report" className="flex flex-col gap-3">
        <h2 id="report" className="text-2xl">
          {t("report")}
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("reportHint")}</p>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("contactsHint")}</p>
        {report && (
          <p className="text-sm">{t("period", { from: day(report.from), to: day(report.to) })}</p>
        )}
        {!report || report.stores.length === 0 ? (
          <p className={empty}>{t("noStores")}</p>
        ) : (
          <div className={scroll} tabIndex={0} role="region" aria-labelledby="report">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="py-2 pr-3 text-left font-normal">
                    {t("store")}
                  </th>
                  {COUNTS.map((key) => (
                    <th key={key} scope="col" className="px-2 py-2 text-right font-normal">
                      {t(key)}
                    </th>
                  ))}
                  <th scope="col" className="py-2 pl-4 text-left font-normal">
                    {t("sources")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.stores.map((s) => (
                  <tr key={s.storeId} className="border-b last:border-0">
                    <th scope="row" className="py-3 pr-3 text-left font-medium">
                      {s.storeName}
                    </th>
                    {COUNTS.map((key) => (
                      <td
                        key={key}
                        className={cn(
                          "px-2 py-3 text-right tabular-nums",
                          key === "confirmed" && "font-semibold",
                        )}
                      >
                        {s[key]}
                      </td>
                    ))}
                    <td className="py-3 pl-4">
                      {s.sources.length === 0
                        ? t("none")
                        : s.sources
                            .map((r) =>
                              t("sourceValue", {
                                source: source(r.source as "INSTAGRAM"),
                                count: r.visits,
                              }),
                            )
                            .join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="uses" className="flex flex-col gap-3">
        <h2 id="uses" className="text-2xl">
          {t("uses")}
        </h2>
        {uses.content.length === 0 ? (
          <p className={empty}>{t("noUses")}</p>
        ) : (
          <div className={scroll} tabIndex={0} role="region" aria-labelledby="uses">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b text-left">
                  {(
                    [
                      "customer",
                      "store",
                      "code",
                      "discount",
                      "influencer",
                      "storeConfirmed",
                      "customerConfirmed",
                    ] as const
                  ).map((key) => (
                    <th key={key} scope="col" className="py-2 pr-3 font-normal">
                      {t(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {uses.content.map((u) => (
                  <tr key={u.id} className="border-b align-top last:border-0">
                    <th scope="row" className="py-3 pr-3 text-left font-medium">
                      {u.customerName ?? t("deleted")}
                      {u.customerPhone && (
                        <span className="block font-normal text-muted-foreground">
                          {u.customerPhone}
                        </span>
                      )}
                    </th>
                    <td className="py-3 pr-3">{u.storeName}</td>
                    <td className="py-3 pr-3 font-mono whitespace-nowrap">{u.code}</td>
                    <td className="py-3 pr-3 tabular-nums">
                      {t("percentValue", { percent: u.percent })}
                    </td>
                    <td className="py-3 pr-3">{u.influencerName ?? t("none")}</td>
                    <td className="py-3 pr-3 whitespace-nowrap">{side(u.storeConfirmedAt)}</td>
                    <td className="py-3 pr-3 whitespace-nowrap">{side(u.customerConfirmedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {uses.totalPages > 1 && (
          <nav aria-label={t("pagination")} className="flex items-center justify-between gap-3">
            {page > 0 ? (
              <Link href={`/admin/promo?page=${page - 1}`} prefetch={false} className={pager}>
                <ChevronLeft aria-hidden />
                {t("prev")}
              </Link>
            ) : (
              <span />
            )}
            {page + 1 < uses.totalPages ? (
              <Link href={`/admin/promo?page=${page + 1}`} prefetch={false} className={pager}>
                {t("next")}
                <ChevronRight aria-hidden />
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </section>

      <section aria-labelledby="influencers" className="flex flex-col gap-3">
        <h2 id="influencers" className="text-2xl">
          {t("influencers")}
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("influencersHint")}</p>
        <PromoIntl>
          <Influencers rows={influencers} />
        </PromoIntl>
      </section>

      <section aria-labelledby="phones" className="flex flex-col gap-3">
        <h2 id="phones" className="text-2xl">
          {t("phones")}
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("phonesHint")}</p>
        <PromoIntl>
          <ReleasePhone />
        </PromoIntl>
      </section>
    </div>
  );
}

/** Promo codes for the admin (#399): the three-month report, every sale, influencer codes. */
export default function Page({ searchParams }: PageProps<"/[locale]/admin/promo">) {
  return (
    <AdminPage page="promo">
      <Promo searchParams={searchParams} />
    </AdminPage>
  );
}
