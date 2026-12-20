import { getTranslations } from "next-intl/server";
import { adminApi } from "@/lib/api/admin";

/** Stores whose changed VOEN nobody has confirmed (#478), blinking on the tab; nothing when there are none. */
export async function TaxIdCheckCount() {
  const [count, t] = await Promise.all([
    adminApi.taxIdChecks().catch(() => 0),
    getTranslations("Admin.stores.taxIdCheck"),
  ]);
  if (count === 0) return null;
  return (
    <span
      title={t("count", { count })}
      className="blink-alert rounded-full bg-destructive px-1.5 text-xs font-semibold text-on-destructive tabular-nums"
    >
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{t("count", { count })}</span>
    </span>
  );
}
