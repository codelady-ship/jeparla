import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AdminPage, first } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { IntakeTime } from "@/components/admin/intake-time";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { adminContext } from "@/lib/admin/server";
import { bakuDateTime } from "@/lib/merchant/intake";

export const generateMetadata = () => adminMetadata("intake");

const SIZE = 20;

type SP = PageProps<"/[locale]/admin/intake">["searchParams"];

async function Queue({ searchParams }: { searchParams: SP }) {
  const [{ api }, sp, t, ts, tc] = await Promise.all([
    adminContext(),
    searchParams,
    getTranslations("Admin.intake"),
    getTranslations("Admin.storeStatus"),
    getTranslations("Admin.checkStatus"),
  ]);
  const raw = Number(first(sp.page));
  const page = Number.isInteger(raw) && raw > 0 ? raw : 0;
  const data = await api.intake({ page, size: SIZE });
  const now = new Date();
  if (data.content.length === 0)
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        {t("empty")}
      </p>
    );
  const pager = buttonVariants({ variant: "outline", size: "lg" });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("count", { count: data.totalElements })}</p>
      <ul className="flex flex-col gap-3">
        {data.content.map((s) => (
          <li
            key={s.storeId}
            className="flex flex-col gap-4 rounded-lg border bg-card p-4 lg:flex-row lg:items-center lg:justify-between"
          >
            <div className="flex min-w-0 flex-col gap-2">
              <h2 className="text-xl break-words">{s.storeName}</h2>
              <IntakeTime readyBy={s.readyBy} now={now} />
              <p className="text-sm">
                {t("photos", { count: s.photos })}, {t("products", { count: s.products })}
                {s.singlePhotos > 0 && <> ({t("single", { count: s.singlePhotos })})</>}
              </p>
              <p className="text-sm text-muted-foreground">
                {t("came", { at: bakuDateTime(s.waitingSince) })}
                {s.lastUploadAt !== s.waitingSince &&
                  `, ${t("last", { at: bakuDateTime(s.lastUploadAt) })}`}
              </p>
              {(s.storeStatus !== "APPROVED" || s.sellerStatus !== "VERIFIED") && (
                <p className="flex flex-wrap gap-2">
                  <Badge variant="outline">{t("storeState", { status: ts(s.storeStatus) })}</Badge>
                  <Badge variant="outline">
                    {t("sellerState", { status: tc(s.sellerStatus) })}
                  </Badge>
                </p>
              )}
            </div>
            <Link
              href={`/admin/intake/${s.storeId}`}
              aria-label={t("openNamed", { store: s.storeName })}
              className={buttonVariants({ size: "lg", className: "shrink-0 self-start" })}
            >
              {t("open")}
              <ArrowRight aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {data.totalPages > 1 && (
        <nav aria-label={t("pagination")} className="flex items-center justify-between gap-3">
          {page > 0 ? (
            <Link href={`/admin/intake?page=${page - 1}`} prefetch={false} className={pager}>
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
            <Link href={`/admin/intake?page=${page + 1}`} prefetch={false} className={pager}>
              {t("next")}
              <ChevronRight aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}

/** Stores whose uploads wait for the Jeparla team (V79), the longest waiting first. */
export default function Page({ searchParams }: PageProps<"/[locale]/admin/intake">) {
  return (
    <AdminPage page="intake">
      <Queue searchParams={searchParams} />
    </AdminPage>
  );
}
