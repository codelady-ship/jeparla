import { getFormatter, getTranslations } from "next-intl/server";
import { api } from "@/lib/api";

/** Real totals from the database (#402); nothing until ten approved stores have joined. */
export async function SiteStats() {
  const stats = await api.getSiteStats().catch(() => null);
  if (!stats || stats.stores === null || stats.customers === null) return null;
  const [t, format] = await Promise.all([getTranslations("Home.stats"), getFormatter()]);
  return (
    <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-4">
      {(["stores", "customers"] as const).map((key) => (
        <div key={key} className="flex flex-col-reverse">
          <dt className="text-sm text-muted-foreground">{t(key)}</dt>
          <dd className="font-heading text-4xl tabular-nums">{format.number(stats[key] ?? 0)}</dd>
        </div>
      ))}
    </dl>
  );
}
