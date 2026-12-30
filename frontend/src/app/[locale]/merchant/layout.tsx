import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { MerchantNav } from "@/components/merchant/merchant-nav";
import { UnreadCount } from "@/components/notifications/unread-count";
import { UnreadAnswers } from "@/components/team-chat/unread-answers";
import { Suspense } from "react";
import { USING_MOCK } from "@/lib/api";

export default async function MerchantLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations("Merchant");
  return (
    <div className="container-page flex flex-1 flex-col gap-6 py-6 sm:py-10">
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium tracking-wide text-gold-text uppercase">{t("title")}</p>
        <MerchantNav
          label={t("nav.label")}
          labels={{
            dashboard: t("nav.dashboard"),
            products: t("nav.products"),
            pricing: t("nav.pricing"),
            import: t("nav.import"),
            posts: t("nav.posts"),
            interest: t("nav.interest"),
            crm: t("nav.crm"),
            promo: t("nav.promo"),
            share: t("nav.share"),
            profile: t("nav.profile"),
            documents: t("nav.documents"),
            jeparla: t("nav.jeparla"),
            notifications: t("nav.notifications"),
          }}
          badges={{
            jeparla: (
              <Suspense fallback={null}>
                <UnreadAnswers />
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
