import { Heart, ImageOff, MessageCircle, ShoppingBag, Target } from "lucide-react";
import Image from "next/image";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import {
  INTEREST_DAYS,
  INTEREST_KEYS,
  type InterestCounts,
  type InterestDays,
  type InterestProduct,
} from "@/types/interest";
import { cn } from "cn";

/**
 * Shared parts of the merchant and admin interest panels (#359): the period switch, the four
 * totals and the table by product. Counts only: no buyer is ever named here.
 */
type Ns = "Merchant.interest" | "Admin.interest";

const ICONS = {
  favorites: Heart,
  cartAdds: ShoppingBag,
  contactClicks: MessageCircle,
  priceAlerts: Target,
} as const;

/** Links that keep the other query values (e.g. the admin store filter) and reset the page. */
export async function InterestPeriods({
  ns,
  path,
  days,
  query = {},
}: {
  ns: Ns;
  path: string;
  days: InterestDays;
  query?: Record<string, string>;
}) {
  const t = await getTranslations(ns);
  return (
    <nav aria-label={t("window")} className="flex gap-1">
      {INTEREST_DAYS.map((d) => (
        <Link
          key={d}
          href={`${path}?${new URLSearchParams({ ...query, days: String(d) })}`}
          prefetch={false}
          aria-current={d === days ? "page" : undefined}
          className={cn(
            "flex h-10 items-center rounded-md border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            d === days ? "bg-primary text-primary-foreground" : "hover:bg-muted",
          )}
        >
          {t("days", { days: d })}
        </Link>
      ))}
    </nav>
  );
}

export async function InterestTotals({ ns, totals }: { ns: Ns; totals: InterestCounts }) {
  const [t, format] = await Promise.all([getTranslations(ns), getFormatter()]);
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {INTEREST_KEYS.map((key) => {
        const Icon = ICONS[key];
        return (
          <div key={key} className="flex flex-col gap-2 rounded-lg border bg-card p-4 sm:p-5">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon aria-hidden className="size-4 shrink-0" />
              {t(key)}
            </p>
            <p className="text-3xl font-semibold tabular-nums">{format.number(totals[key])}</p>
          </div>
        );
      })}
    </div>
  );
}

/** A cell on a phone: its column name on the left, the value on the right. */
const LABELLED =
  "max-sm:flex max-sm:justify-between max-sm:gap-2 max-sm:p-0 max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]";

export async function InterestTable({
  ns,
  rows,
}: {
  ns: Ns;
  rows: (InterestProduct & { store?: { id: number; name: string; slug: string } })[];
}) {
  const [t, format, locale] = await Promise.all([
    getTranslations(ns),
    getFormatter(),
    getLocale() as Promise<Locale>,
  ]);
  const showStore = rows.some((r) => r.store);
  const when = (iso: string | null) =>
    iso
      ? format.dateTime(new Date(iso), {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Asia/Baku",
        })
      : t("none");
  return (
    <div className="sm:overflow-x-auto">
      {/* On a phone every row is a card with its own labels. The roles are written out, because
          a table that is not laid out as one loses them. */}
      <table role="table" className="w-full text-sm max-sm:block sm:min-w-[40rem]">
        <caption className="mb-2 text-left font-medium max-sm:block">{t("table")}</caption>
        <thead role="rowgroup" className="text-muted-foreground max-sm:sr-only">
          <tr role="row" className="border-b">
            <th role="columnheader" scope="col" className="py-2 pr-3 text-left font-normal">
              {t("product")}
            </th>
            {showStore && (
              <th role="columnheader" scope="col" className="py-2 pr-3 text-left font-normal">
                {t("store")}
              </th>
            )}
            {INTEREST_KEYS.map((key) => (
              <th
                key={key}
                role="columnheader"
                scope="col"
                className="px-2 py-2 text-right font-normal"
              >
                {t(key)}
              </th>
            ))}
            <th role="columnheader" scope="col" className="py-2 pl-3 text-right font-normal">
              {t("lastActivity")}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-sm:flex max-sm:flex-col max-sm:gap-3">
          {rows.map((r) => (
            <tr
              key={r.productId}
              role="row"
              className="border-b last:border-0 max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-6 max-sm:gap-y-1 max-sm:rounded-lg max-sm:border max-sm:bg-card max-sm:p-4 max-sm:last:border"
            >
              <th
                role="rowheader"
                scope="row"
                className="py-2 pr-3 text-left font-medium max-sm:col-span-2 max-sm:pt-0 max-sm:pr-0"
              >
                <div className="flex items-center gap-3">
                  <span className="relative inline-flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                    {r.imageUrl ? (
                      <Image
                        src={r.imageUrl}
                        alt=""
                        fill
                        sizes="48px"
                        unoptimized={r.imageUrl.endsWith(".svg")}
                        className="object-cover"
                      />
                    ) : (
                      <ImageOff aria-hidden className="size-4 text-muted-foreground" />
                    )}
                  </span>
                  <Link
                    href={`/products/${r.slug}`}
                    prefetch={false}
                    className="line-clamp-2 link-underline"
                  >
                    {r.name[locale] || r.name.az}
                  </Link>
                </div>
              </th>
              {showStore && (
                <td
                  role="cell"
                  data-label={t("store")}
                  className={cn("py-2 pr-3 text-left max-sm:col-span-2", LABELLED)}
                >
                  {r.store && (
                    <Link
                      href={`/stores/${r.store.slug}`}
                      prefetch={false}
                      className="link-underline"
                    >
                      {r.store.name}
                    </Link>
                  )}
                </td>
              )}
              {INTEREST_KEYS.map((key) => (
                <td
                  key={key}
                  role="cell"
                  data-label={t(key)}
                  className={cn("px-2 py-2 text-right tabular-nums", LABELLED)}
                >
                  {format.number(r[key])}
                </td>
              ))}
              <td
                role="cell"
                data-label={t("lastActivity")}
                className={cn(
                  "py-2 pl-3 text-right whitespace-nowrap text-muted-foreground max-sm:col-span-2",
                  LABELLED,
                )}
              >
                {r.lastActivityAt ? (
                  <time dateTime={r.lastActivityAt}>{when(r.lastActivityAt)}</time>
                ) : (
                  when(null)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
