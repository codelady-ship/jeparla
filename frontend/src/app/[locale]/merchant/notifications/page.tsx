import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { merchantMetadata } from "@/components/merchant/merchant-shell";
import { ReadAllButton } from "@/components/merchant/read-all-button";
import { NotificationItems } from "@/components/notifications/notification-items";
import { NotificationPager } from "@/components/notifications/notification-pager";
import { pageParam } from "@/components/ui/pager";
import { Skeleton } from "@/components/ui/skeleton";
import { USING_MOCK } from "@/lib/api";
import { notifications } from "@/lib/api/account";
import { merchantContext } from "@/lib/merchant/server";

export const generateMetadata = () => merchantMetadata("notifications");

type SP = PageProps<"/[locale]/merchant/notifications">["searchParams"];

/** Each text was written in the seller's language when the decision was made (#138). */
async function List({ searchParams }: { searchParams: SP }) {
  const [, sp] = await Promise.all([merchantContext({ storeRequired: false }), searchParams]);
  const [t, tn, page] = await Promise.all([
    getTranslations("Merchant.notifications"),
    getTranslations("Account.notifications"),
    notifications(pageParam(sp.page)),
  ]);
  if (page.totalElements === 0)
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        {t("empty")}
      </p>
    );
  return (
    <div className="flex flex-col gap-4">
      {page.content.some((n) => !n.readAt) && <ReadAllButton label={t("readAll")} />}
      <NotificationItems items={page.content} labels={{ unread: t("unread"), open: tn("open") }} />
      <NotificationPager data={page} path="/merchant/notifications" />
    </div>
  );
}

export default async function MerchantNotificationsPage({
  searchParams,
}: PageProps<"/[locale]/merchant/notifications">) {
  const [t, tm] = await Promise.all([
    getTranslations("Merchant.notifications"),
    getTranslations("Merchant"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {USING_MOCK ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {tm("sampleOnly")}
        </p>
      ) : (
        <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
          <List searchParams={searchParams} />
        </Suspense>
      )}
    </div>
  );
}
