import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { adminMetadata } from "@/components/admin/admin-shell";
import { ReadAllButton } from "@/components/merchant/read-all-button";
import { NotificationItems } from "@/components/notifications/notification-items";
import { NotificationPager } from "@/components/notifications/notification-pager";
import { pageParam } from "@/components/ui/pager";
import { Skeleton } from "@/components/ui/skeleton";
import { adminContext } from "@/lib/admin/server";
import { USING_MOCK } from "@/lib/api";
import { notifications } from "@/lib/api/account";
import { demoNotices } from "@/lib/api/mock/notices-demo";

export const generateMetadata = () => adminMetadata("notifications");

type SP = PageProps<"/[locale]/admin/notifications">["searchParams"];

/** The signed-in admin's own notifications, what waits for a decision (#633) and plan periods of
 * stores (#397) among them. */
async function List({ searchParams }: { searchParams: SP }) {
  const [, sp] = await Promise.all([adminContext(), searchParams]);
  const [t, ta] = await Promise.all([
    getTranslations("Account.notifications"),
    getTranslations("Admin.notifications"),
  ]);
  const page = USING_MOCK ? demoNotices() : await notifications(pageParam(sp.page));
  if (page.totalElements === 0)
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        {t("empty")}
      </p>
    );
  return (
    <div className="flex flex-col gap-4">
      {page.content.some((n) => !n.readAt) && <ReadAllButton label={t("readAll")} />}
      <NotificationItems
        items={page.content}
        labels={{
          unread: t("unread"),
          open: t("open"),
          handled: ta("handled"),
          read: ta("read"),
          readNamed: (title) => ta("readNamed", { title }),
          count: (count, kind) => ta("count", { count, kind }),
        }}
      />
      <NotificationPager data={page} path="/admin/notifications" />
    </div>
  );
}

export default async function AdminNotificationsPage({
  searchParams,
}: PageProps<"/[locale]/admin/notifications">) {
  const t = await getTranslations("Admin.notifications");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
