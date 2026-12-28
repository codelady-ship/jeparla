import { getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { TaxIdCheckCount } from "@/components/admin/tax-id-check-count";
import { UnreadCount } from "@/components/notifications/unread-count";
import { USING_MOCK } from "@/lib/api";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations("Admin");
  return (
    <div className="container-page flex flex-1 flex-col gap-6 py-6 sm:py-10">
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium tracking-wide text-gold-text uppercase">{t("title")}</p>
        <AdminNav
          label={t("nav.label")}
          labels={{
            overview: t("overview.title"),
            intake: t("intake.title"),
            chats: t("chats.title"),
            stores: t("stores.title"),
            products: t("products.title"),
            checks: t("checks.title"),
            evidence: t("evidence.title"),
            suspensions: t("suspensions.title"),
            reports: t("reports.title"),
            interest: t("interest.title"),
            promo: t("promo.title"),
            prices: t("prices.title"),
            catalog: t("catalog.title"),
            aiModels: t("aiModels.title"),
            photos: t("photos.title"),
            users: t("users.title"),
            audit: t("audit.title"),
            notifications: t("notifications.title"),
          }}
          badges={{
            stores: (
              <Suspense fallback={null}>
                <TaxIdCheckCount />
              </Suspense>
            ),
            notifications: (
              <Suspense fallback={null}>
                <UnreadCount />
              </Suspense>
            ),
          }}
        />
      </div>
      {USING_MOCK && <p className="text-xs text-muted-foreground">{t("demoNote")}</p>}
      {children}
    </div>
  );
}
