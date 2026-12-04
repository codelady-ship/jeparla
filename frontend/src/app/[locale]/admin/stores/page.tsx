import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AdminIntl, adminMetadata } from "@/components/admin/admin-shell";
import { DemoShowcaseCard } from "@/components/admin/demo-showcase-card";
import { StoresList } from "@/components/admin/stores-list";
import { USING_MOCK } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";
import { STORE_FILTERS, pickStatus } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";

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
      </div>
      {/* The sample data mode is a demo catalog already; the showcase is for the real API only. */}
      {!USING_MOCK && (
        <AdminIntl>
          <DemoShowcaseCard />
        </AdminIntl>
      )}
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
