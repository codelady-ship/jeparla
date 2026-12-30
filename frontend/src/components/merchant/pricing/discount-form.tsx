"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { RadioGroupField, TextField } from "@/components/sell/fields";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { sendJson } from "@/lib/merchant/client";
import {
  addDays,
  campaignBody,
  dayLabel,
  daysBetween,
  previewParts,
  type DiscountForm as Form,
} from "@/lib/merchant/smart-pricing";
import { formatPrice } from "@/lib/money";
import { notices } from "@/lib/notice";
import type { MerchantProductRow } from "@/types/merchant";
import type {
  Campaign,
  CampaignInput,
  CampaignKind,
  CampaignPreview,
  CampaignPreviewVariant,
  DiscountType,
  FloorType,
  Holiday,
} from "@/types/smart-pricing";
import { useErrorText } from "./use-error-text";

const KINDS = ["DAILY_DECREASE", "SPECIAL", "HOLIDAY"] as const satisfies readonly CampaignKind[];

/**
 * The small daily discount with its lowest price (#360). The plan shows every day as the backend
 * computes it; a large one is asked in parts (#386). Only a seen plan can be started.
 */
export function DiscountForm({
  products,
  names,
  today,
  holidays,
  initialHoliday,
}: {
  products: MerchantProductRow[];
  names: Map<number, string>;
  /** The business day in Baku (yyyy-MM-dd). */
  today: string;
  /** Coming holidays, the nearest first; without one the holiday choice is left out. */
  holidays: Holiday[];
  initialHoliday: number | null;
}) {
  const t = useTranslations("Merchant.smartPricing.discount");
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const router = useRouter();
  /** The week up to the holiday, its day included; the seller can change both days. */
  const forHoliday = (h: Holiday): Partial<Form> => {
    const week = addDays(h.date, -6);
    return {
      kind: "HOLIDAY",
      name: h.name[locale] || h.name.az,
      startsOn: week < today ? today : week,
      endsOn: h.date,
    };
  };
  const invited = holidays.find((h) => h.id === initialHoliday);
  const [holiday, setHoliday] = useState(invited ?? holidays[0]);
  const [form, setForm] = useState<Form>(() => ({
    name: t("defaultName", { date: dayLabel(today) }),
    kind: "DAILY_DECREASE",
    discountType: "PERCENT",
    discountValue: "1",
    floorType: "METAL_PERCENT",
    floorValue: "10",
    startsOn: today,
    endsOn: addDays(today, 9),
    ...(invited && forHoliday(invited)),
  }));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<{
    body: CampaignInput;
    variants: CampaignPreviewVariant[];
  } | null>(null);
  const ids = products.map((p) => p.id);
  const current = plan && plan.body.productIds.join() === ids.join() ? plan : null;
  // Bijouterie has no metal value, so its lowest price is an amount (the backend refuses the other).
  const fashion = products.some((p) => p.materialKind === "FASHION");
  const floorType: FloorType = fashion ? "FIXED" : form.floorType;
  const unit = form.discountType === "PERCENT" ? "%" : "₼";

  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setPlan(null);
  };

  async function preview() {
    const built = campaignBody(ids, { ...form, floorType });
    setPlan(null);
    if (!built.ok) return setErrors(built.errors);
    setErrors({});
    setBusy(true);
    const variants: CampaignPreviewVariant[] = [];
    for (const productIds of previewParts(products, daysBetween(form.startsOn, form.endsOn))) {
      const result = await sendJson<CampaignPreview>("POST", "/api/merchant/campaigns/preview", {
        ...built.body,
        productIds,
      });
      if (!result.ok) {
        setBusy(false);
        return setErrors(result.errors);
      }
      variants.push(...result.data.variants);
    }
    setBusy(false);
    setPlan({ body: built.body, variants });
  }

  async function start() {
    if (!current) return;
    setBusy(true);
    const result = await sendJson<Campaign>("POST", "/api/merchant/campaigns", current.body);
    setBusy(false);
    if (!result.ok) return setErrors(result.errors);
    setPlan(null);
    notices.show(t(result.data.status === "RUNNING" ? "started" : "planned"));
    router.refresh();
  }

  const text = (
    key: "name" | "discountValue" | "floorValue" | "startsOn" | "endsOn",
    label: string,
    props: Partial<Parameters<typeof TextField>[0]> = {},
  ) => (
    <TextField
      id={`discount-${key}`}
      label={label}
      value={form[key]}
      autoComplete="off"
      onChange={(e) => set({ [key]: e.target.value })}
      error={errorText(errors[key])}
      {...props}
    />
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void preview();
      }}
    >
      <p className="text-sm text-muted-foreground">{t("intro")}</p>
      <RadioGroupField
        id="discount-kind"
        label={t("kind")}
        value={form.kind}
        onChange={(v) =>
          set(v === "HOLIDAY" && holiday ? forHoliday(holiday) : { kind: v as CampaignKind })
        }
        options={KINDS.filter((k) => k !== "HOLIDAY" || holidays.length > 0).map((k) => ({
          value: k,
          label: t(`kinds.${k}.title`),
          hint: t(`kinds.${k}.text`),
        }))}
      />
      {form.kind === "HOLIDAY" && holiday && (
        <label className="flex flex-col gap-2 text-sm font-medium">
          {t("holiday")}
          <select
            value={holiday.id}
            onChange={(e) => {
              const next = holidays.find((h) => h.id === Number(e.target.value))!;
              setHoliday(next);
              set(forHoliday(next));
            }}
            className="h-11 rounded-lg border border-input bg-background px-2.5 text-base font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
          >
            {holidays.map((h) => (
              <option key={h.id} value={h.id}>
                {`${h.name[locale] || h.name.az}, ${dayLabel(h.date)}`}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2 text-sm font-medium">
          {t("type")}
          <select
            value={form.discountType}
            onChange={(e) => set({ discountType: e.target.value as DiscountType })}
            className="h-11 rounded-lg border border-input bg-background px-2.5 text-base font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
          >
            <option value="PERCENT">{t("types.PERCENT")}</option>
            <option value="AMOUNT">{t("types.AMOUNT")}</option>
          </select>
        </label>
        {text(
          "discountValue",
          t(`value.${form.kind === "DAILY_DECREASE" ? "DAILY" : "SPECIAL"}`, { unit }),
          {
            inputMode: "decimal",
          },
        )}
      </div>
      {fashion ? (
        <p className="rounded-lg bg-muted p-3 text-sm">{t("fashionFloor")}</p>
      ) : (
        <RadioGroupField
          id="discount-floor"
          label={t("floor")}
          value={floorType}
          onChange={(v) => set({ floorType: v as FloorType })}
          options={(["METAL_PERCENT", "FIXED"] as const).map((f) => ({
            value: f,
            label: t(`floors.${f}.title`),
            hint: t(`floors.${f}.text`),
          }))}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {text("floorValue", t(`floorValue.${floorType}`), { inputMode: "decimal" })}
        {text("startsOn", t("startsOn"), { type: "date", min: today })}
        {text("endsOn", t("endsOn"), {
          type: "date",
          min: form.startsOn || today,
          hint: t("endsOnHint"),
        })}
      </div>
      {text("name", t("name"), { maxLength: 80, hint: t("nameHint") })}
      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errorText(errors.form)}
        </p>
      )}
      <Button
        type="submit"
        variant={current ? "outline" : "default"}
        size="lg"
        disabled={busy}
        className="self-start"
      >
        {t("preview")}
      </Button>

      {current && (
        <section aria-labelledby="discount-plan" className="flex flex-col gap-3">
          <h3 id="discount-plan" className="font-sans text-base font-semibold">
            {t("plan.title")}
          </h3>
          <ul className="divide-y rounded-lg border bg-card">
            {current.variants.map((v) => (
              <li key={v.variantId} className="p-3">
                <PlanRow variant={v} name={names.get(v.productId) ?? v.sku} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{t("plan.note")}</p>
          <Button
            type="button"
            size="lg"
            disabled={busy}
            className="self-start"
            onClick={() => void start()}
          >
            {t(current.body.startsOn === today ? "start" : "schedule")}
          </Button>
        </section>
      )}
    </form>
  );
}

/** One size: the first and last day at a glance, every day on demand (drawn only when opened). */
function PlanRow({ variant: v, name }: { variant: CampaignPreviewVariant; name: string }) {
  const t = useTranslations("Merchant.smartPricing.discount.plan");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const money = (m: { amount: string }) => formatPrice(m.amount, locale);
  const first = v.days[0];
  const last = v.days[v.days.length - 1];
  return (
    <details className="text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer flex-col justify-center gap-1 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="font-medium">
          {name}
          {v.size && ` · ${t("size", { size: v.size })}`}
        </span>
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
          <span>{t("own", { price: money(v.price) })}</span>
          <span>{t("first", { price: money(first.price) })}</span>
          <span>{t("last", { price: money(last.price) })}</span>
          <span>{v.floor ? t("floor", { price: money(v.floor) }) : t("noFloor")}</span>
        </span>
      </summary>
      {open && (
        <table className="mt-2 w-full max-w-md">
          <caption className="sr-only">{t("caption", { name })}</caption>
          <thead>
            <tr className="border-b text-left">
              <th scope="col" className="py-1.5 pr-4 font-medium">
                {t("day")}
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                {t("price")}
              </th>
            </tr>
          </thead>
          <tbody>
            {v.days.map((d) => (
              <tr key={d.date} className="border-b last:border-0">
                <th scope="row" className="py-1.5 pr-4 text-left font-normal tabular-nums">
                  {dayLabel(d.date)}
                </th>
                <td className="py-1.5 text-right tabular-nums">
                  {money(d.price)}
                  {d.atFloor && (
                    <span className="block text-xs text-muted-foreground">{t("atFloor")}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}
