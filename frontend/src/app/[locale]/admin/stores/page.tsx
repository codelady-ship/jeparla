import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AdminIntl, adminMetadata } from "@/components/admin/admin-shell";
import { StoresList } from "@/components/admin/stores-list";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { STORE_FILTERS, pickStatus } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";
import { bakuDay, PLAN_FILTERS } from "@/lib/store-plan";

export const generateMetadata = () => adminMetadata("stores");

type SP = PageProps<"/[locale]/admin/stores">["searchParams"];

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function List({ searchParams }: { searchParams: SP }) {
  const [{ api }, sp] = await Promise.all([adminContext(), searchParams]);
  const rows = await api.stores();
  return (
    <AdminIntl>
      <StoresList
        rows={rows}
        initialQuery={first(sp.q)}
        initialStatus={pickStatus(first(sp.status), STORE_FILTERS, "ALL")}
        initialPlan={pickStatus(first(sp.plan), PLAN_FILTERS, "ALL")}
        today={bakuDay(new Date())}
      />
    </AdminIntl>
  );
}

export default async function Page({ searchParams }: PageProps<"/[locale]/admin/stores">) {
  const t = await getTranslations("Admin.stores");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
        <Link
          href="/admin/stores/samples"
          className={buttonVariants({
            variant: "outline",
            size: "lg",
            className: "mt-2 self-start",
          })}
        >
          {(await getTranslations("Admin.samples"))("title")}
        </Link>
      </div>
      <Suspense
        fallback={
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-11 w-full" />
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 w-full rounded-lg" />
            ))}
          </div>
        }
      >
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
