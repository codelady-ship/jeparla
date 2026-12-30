import { ChevronLeft, ChevronRight } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ExpenseDialog, GoalForm, SaleDialog } from "@/components/crm/crm-forms";
import { CrmIntl } from "@/components/crm/crm-intl";
import { merchantMetadata } from "@/components/merchant/merchant-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { USING_MOCK } from "@/lib/api";
import { crmMonth } from "@/lib/api/crm";
import { monthNotes, moveMonth, parseMonth, thisMonth } from "@/lib/crm/month";
import { merchantContext } from "@/lib/merchant/server";
import { formatPrice } from "@/lib/money";
import { cn } from "cn";

export const generateMetadata = () => merchantMetadata("crm");

type SP = PageProps<"/[locale]/merchant/crm">["searchParams"];

const row = "flex items-center justify-between gap-3 py-2 pr-1 pl-4 text-sm";
const empty = "rounded-lg border border-dashed p-6 text-sm text-muted-foreground";

async function Books({ searchParams }: { searchParams: SP }) {
  const month = parseMonth((await searchParams).month);
  await merchantContext();
  const [t, kinds, format, locale, data] = await Promise.all([
    getTranslations("Crm"),
    getTranslations("Crm.kinds"),
    getFormatter(),
    getLocale(),
    crmMonth(month),
  ]);
  const money = (amount: string) => formatPrice(amount, locale);
  // Noon, so that no time zone moves the day.
  const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const day = (iso: string) => format.dateTime(at(iso), { day: "numeric", month: "long" });
  const name = format.dateTime(at(`${month}-15`), { month: "long", year: "numeric" });
  const current = thisMonth();
  // A new row starts today, or on the first day of another month.
  const start =
    month === current
      ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku" }).format(new Date())
      : `${month}-01`;
  const step = (by: number, label: string, icon: React.ReactNode) => (
    <Link
      href={`/merchant/crm?month=${moveMonth(month, by)}`}
      prefetch={false}
      aria-label={label}
      className={cn(buttonVariants({ variant: "outline", size: "icon" }), "size-11")}
    >
      {icon}
    </Link>
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3">
        {step(-1, t("previous"), <ChevronLeft aria-hidden />)}
        <h2 className="min-w-40 text-center text-2xl">{name}</h2>
        {step(1, t("next"), <ChevronRight aria-hidden />)}
        {USING_MOCK && <Badge variant="outline">{t("sample")}</Badge>}
      </div>

      <section
        aria-labelledby="result"
        className="flex flex-col gap-3 rounded-lg border bg-card p-5"
      >
        <h2 id="result" className="text-2xl">
          {t("result")}
        </h2>
        <ul className="flex flex-col gap-2">
          {monthNotes(data).map((n) => (
            <li key={n.key} className={cn(n.key === "loss" && "font-medium text-destructive")}>
              {t(`notes.${n.key}`, {
                ...n,
                ...("amount" in n && { amount: money(n.amount) }),
                ...("kind" in n && { kind: kinds(n.kind) }),
              })}
            </li>
          ))}
        </ul>
        <CrmIntl>
          <GoalForm key={month} month={month} goal={data.goal} />
        </CrmIntl>
      </section>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            ["revenue", data.revenue],
            ["cost", data.cost],
            ["expenses", data.expensesTotal],
            ["profit", data.profit],
          ] as const
        ).map(([key, value]) => (
          <div key={key} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
            <dt className="text-sm text-muted-foreground">{t(`totals.${key}`)}</dt>
            <dd className="text-xl font-semibold break-words tabular-nums">{money(value)}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="sales" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="sales" className="text-2xl">
            {t("sales")}
          </h2>
          <CrmIntl>
            <SaleDialog day={start} />
          </CrmIntl>
        </div>
        {data.sales.length === 0 ? (
          <p className={empty}>{t("noSales")}</p>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {data.sales.map((s) => (
              <li key={s.id} className={row}>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium break-words">
                    {s.title}
                    {s.open && <Badge variant="outline">{t("openMark")}</Badge>}
                  </p>
                  <p className="text-muted-foreground">
                    {day(s.day)}
                    {", "}
                    {s.cost === null ? t("costMissing") : t("costLine", { amount: money(s.cost) })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="font-medium tabular-nums">{money(s.price)}</span>
                  <CrmIntl>
                    <SaleDialog sale={s} day={start} />
                  </CrmIntl>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="expenses" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="expenses" className="text-2xl">
            {t("expenses")}
          </h2>
          <CrmIntl>
            <ExpenseDialog day={start} />
          </CrmIntl>
        </div>
        {data.expenses.length === 0 ? (
          <p className={empty}>{t("noExpenses")}</p>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {data.expenses.map((e) => (
              <li key={e.id} className={row}>
                <div className="min-w-0">
                  <p className="font-medium">{kinds(e.kind)}</p>
                  <p className="break-words text-muted-foreground">
                    {[day(e.day), e.note].filter(Boolean).join(", ")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="font-medium tabular-nums">{money(e.amount)}</span>
                  <CrmIntl>
                    <ExpenseDialog expense={e} day={start} />
                  </CrmIntl>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-muted-foreground">{t("privacy")}</p>
    </div>
  );
}

/** The store's own books (#362): sales, expenses, profit and the month in plain words. */
export default async function MerchantCrmPage({
  searchParams,
}: PageProps<"/[locale]/merchant/crm">) {
  const t = await getTranslations("Crm");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="max-w-2xl text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
        <Books searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
