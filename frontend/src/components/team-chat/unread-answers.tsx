import { getTranslations } from "next-intl/server";
import { USING_MOCK } from "@/lib/api";
import { userFetch } from "@/lib/auth/backend";

/** Unread answers of the team next to the cabinet's tab; nothing when there are none or the API is down. */
export async function UnreadAnswers() {
  if (USING_MOCK) return null;
  const [count, t] = await Promise.all([
    userFetch<{ unread: number }>("/team-chat/unread-count").then(
      (r) => r.unread,
      () => 0,
    ),
    getTranslations("Merchant.nav"),
  ]);
  if (count === 0) return null;
  // relative: the hidden words stay inside the scrolling tabs and do not widen the page (#716).
  return (
    <span className="relative rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{t("unread", { count })}</span>
    </span>
  );
}
