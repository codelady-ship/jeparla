import { getTranslations } from "next-intl/server";
import { listHref, Pager } from "@/components/ui/pager";
import type { Page } from "@/types/api";

/** Older notifications (#532): the unread badge counts all of them, so all must be reachable. */
export async function NotificationPager({
  data,
  path,
  hash,
}: {
  data: Pick<Page<unknown>, "page" | "totalPages">;
  path: string;
  /** Section of the page to land on. */
  hash?: string;
}) {
  const t = await getTranslations("Account.notifications");
  return (
    <Pager
      page={data.page}
      totalPages={data.totalPages}
      href={(page) => `${listHref(path, { page })}${hash ? `#${hash}` : ""}`}
      labels={{
        pagination: t("pagination"),
        prev: t("newer"),
        next: t("older"),
        page: t("page", { page: data.page + 1, total: data.totalPages }),
      }}
    />
  );
}
