import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AdminIntl, adminMetadata } from "@/components/admin/admin-shell";
import { SamplesPanel } from "@/components/admin/samples-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { adminContext } from "@/lib/admin/server";

export const generateMetadata = () => adminMetadata("samples");

async function Panel() {
  const { api } = await adminContext();
  return (
    <AdminIntl>
      <SamplesPanel samples={await api.sampleStores()} />
    </AdminIntl>
  );
}

/** Sample stores (#646): pages the admin prepares from a package before the store joins. */
export default async function Page() {
  const t = await getTranslations("Admin");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href="/admin/stores"
          className="touch-target relative mb-2 inline-flex items-center gap-1 self-start link-underline text-sm"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {t("stores.title")}
        </Link>
        <h1 className="text-3xl">{t("samples.title")}</h1>
        <p className="max-w-prose text-muted-foreground">{t("samples.intro")}</p>
      </div>
      <Suspense
        fallback={
          <div className="flex flex-col gap-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-32 w-full rounded-lg" />
            ))}
          </div>
        }
      >
        <Panel />
      </Suspense>
    </div>
  );
}
