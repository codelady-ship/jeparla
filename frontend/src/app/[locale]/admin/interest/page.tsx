import { ChevronLeft, ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AdminPage, first } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { InterestPeriods, InterestTable } from "@/components/interest/interest-panel";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { USING_MOCK } from "@/lib/api";
import { adminContext } from "@/lib/admin/server";
import { parseInterestDays } from "@/types/interest";
import { cn } from "cn";

export const generateMetadata = () => adminMetadata("interest");

const SIZE = 20;
const field =
  "h-10 rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

type SP = PageProps<"/[locale]/admin/interest">["searchParams"];

async function Interest({ searchParams }: { searchParams: SP }) {
  const [{ api }, sp, t] = await Promise.all([
    adminContext(),
    searchParams,
    getTranslations("Admin.interest"),
  ]);
  const days = parseInterestDays(sp.days);
  const storeRaw = Number(first(sp.store));
  const storeId = Number.isInteger(storeRaw) && storeRaw > 0 ? storeRaw : null;
  const pageRaw = Number(first(sp.page));
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 0;
  const [stores, data] = await Promise.all([
    api.stores(),
    api.interest({ days, storeId, page, size: SIZE }),
  ]);
  const query = (extra: Record<string, string>) =>
    `/admin/interest?${new URLSearchParams({
      days: String(days),
      ...(storeId ? { store: String(storeId) } : {}),
      ...extra,
    })}`;
  const pager = cn(buttonVariants({ variant: "outline", size: "sm" }), "h-10");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="days" value={days} />
          <label className="flex flex-col gap-1 text-sm">
            {t("store")}
            <select name="store" defaultValue={storeId ?? ""} className={field}>
              <option value="">{t("allStores")}</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline" className="h-10">
            {t("apply")}
          </Button>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          {USING_MOCK && <Badge variant="outline">{t("demoData")}</Badge>}
          <InterestPeriods
            ns="Admin.interest"
            path="/admin/interest"
            days={days}
            query={storeId ? { store: String(storeId) } : {}}
          />
        </div>
      </div>
      {data.content.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <InterestTable ns="Admin.interest" rows={data.content} />
      )}
      {data.totalPages > 1 && (
        <nav aria-label={t("pagination")} className="flex items-center justify-between gap-3">
          {page > 0 ? (
            <Link href={query({ page: String(page - 1) })} prefetch={false} className={pager}>
              <ChevronLeft aria-hidden />
              {t("prev")}
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm text-muted-foreground tabular-nums">
            {t("page", { page: page + 1, total: data.totalPages })}
          </p>
          {page + 1 < data.totalPages ? (
            <Link href={query({ page: String(page + 1) })} prefetch={false} className={pager}>
              {t("next")}
              <ChevronRight aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
      <p className="text-xs text-muted-foreground">{t("privacy")}</p>
    </div>
  );
}

/** Interest across stores (#359): counts by product with a store filter; never buyer names. */
export default function Page({ searchParams }: PageProps<"/[locale]/admin/interest">) {
  return (
    <AdminPage page="interest">
      <Interest searchParams={searchParams} />
    </AdminPage>
  );
}
