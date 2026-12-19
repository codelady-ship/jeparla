"use client";

import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { TextField } from "@/components/sell/fields";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import type { BulkStatusResult } from "@/lib/merchant/bulk";
import { sendJson } from "@/lib/merchant/client";
import { dayLabel, ruleBody, type RuleForm as Rule } from "@/lib/merchant/smart-pricing";
import { formatDecimal, formatGrams, formatPrice } from "@/lib/money";
import { notices } from "@/lib/notice";
import type { PricingPreview, PricingPreviewVariant } from "@/types/smart-pricing";
import { useErrorText } from "./use-error-text";

type Body = Extract<ReturnType<typeof ruleBody>, { ok: true }>["body"];

/**
 * The store's percentage over the metal price and the lowest and highest price, for the chosen
 * products (#360). The backend computes the new prices first; only a seen plan can be saved.
 */
export function RuleForm({ ids, names }: { ids: number[]; names: Map<number, string> }) {
  const t = useTranslations("Merchant.smartPricing.rule");
  const errorText = useErrorText();
  const router = useRouter();
  const [form, setForm] = useState<Rule>({
    markup: "",
    minBelow: "",
    maxAbove: "",
    linkFixed: false,
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  /** The plan with the exact request it answers: another choice of products needs a new one. */
  const [plan, setPlan] = useState<{ body: Body; data: PricingPreview } | null>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const current = plan && plan.body.ids.join() === ids.join() ? plan : null;

  const set = (patch: Partial<Rule>) => {
    setForm((f) => ({ ...f, ...patch }));
    setPlan(null);
  };

  async function preview() {
    const built = ruleBody(ids, form);
    setRefused([]);
    setPlan(null);
    if (!built.ok) return setErrors(built.errors);
    setErrors({});
    setBusy(true);
    const result = await sendJson<PricingPreview>(
      "POST",
      "/api/merchant/pricing/preview",
      built.body,
    );
    setBusy(false);
    if (!result.ok)
      return setErrors({
        form: result.errors.form,
        markup: result.errors.markupPercent,
        minBelow: result.errors.minBelowPercent,
        maxAbove: result.errors.maxAbovePercent,
      });
    setPlan({ body: built.body, data: result.data });
  }

  async function apply() {
    if (!current) return;
    setBusy(true);
    const result = await sendJson<BulkStatusResult[]>("POST", "/api/merchant/pricing/apply", {
      ...current.body,
      ids: current.data.products.filter((p) => p.ok).map((p) => p.id),
    });
    setBusy(false);
    if (!result.ok) return setErrors({ form: result.errors.form });
    const done = result.data.filter((r) => r.ok).length;
    setRefused(
      result.data
        .filter((r) => !r.ok)
        .map((r) => `${names.get(r.id) ?? r.id}: ${r.message ?? errorText("server")}`),
    );
    setPlan(null);
    notices.show(t("done", { done, total: result.data.length }));
    if (done > 0) router.refresh();
  }

  const ready = current?.data.products.filter((p) => p.ok) ?? [];
  const skipped = current?.data.products.filter((p) => !p.ok) ?? [];
  const field = (key: "markup" | "minBelow" | "maxAbove", placeholder: string) => (
    <TextField
      id={`rule-${key}`}
      label={t(`fields.${key}`)}
      hint={t(`hints.${key}`)}
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      value={form[key]}
      onChange={(e) => set({ [key]: e.target.value })}
      error={errorText(errors[key])}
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
      <div className="grid gap-4 sm:grid-cols-3">
        {field("markup", "20")}
        {field("minBelow", "10")}
        {field("maxAbove", "30")}
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={form.linkFixed}
          onChange={(e) => set({ linkFixed: e.target.checked })}
          aria-describedby="rule-link-hint"
          className="mt-0.5 size-5 shrink-0 accent-primary"
        />
        <span className="flex flex-col gap-1">
          {t("linkFixed")}
          <span id="rule-link-hint" className="text-xs text-muted-foreground">
            {t("linkFixedHint")}
          </span>
        </span>
      </label>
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
        <section aria-labelledby="rule-plan" className="flex flex-col gap-3">
          <h3 id="rule-plan" className="font-sans text-base font-semibold">
            {t("plan.title")}
          </h3>
          {ready.length > 0 && (
            <ul className="divide-y rounded-lg border bg-card">
              {ready.map((p) => (
                <li key={p.id} className="flex flex-col gap-2 p-3">
                  <p className="text-sm font-medium">{names.get(p.id) ?? p.id}</p>
                  <ul className="flex flex-col gap-2">
                    {p.variants.map((v) => (
                      <li key={v.id}>
                        <PlanRow variant={v} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          {skipped.length > 0 && (
            <div className="flex flex-col gap-1 rounded-lg bg-muted p-3 text-sm">
              <p className="font-medium">{t("plan.skipped", { count: skipped.length })}</p>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {skipped.map((p) => (
                  <li key={p.id}>
                    {names.get(p.id) ?? p.id}: {p.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {ready.length > 0 && (
            <>
              <p className="text-xs text-muted-foreground">{t("plan.note")}</p>
              <Button
                type="button"
                size="lg"
                disabled={busy}
                className="self-start"
                onClick={() => void apply()}
              >
                {t("apply", { count: ready.length })}
              </Button>
            </>
          )}
        </section>
      )}
      {refused.length > 0 && (
        <ul
          role="alert"
          className="flex flex-col gap-1 rounded-md border border-destructive/40 p-3 text-sm text-destructive"
        >
          {refused.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
    </form>
  );
}

/** One size: the price now and the new one, with the parts it is made of on demand. */
function PlanRow({ variant: v }: { variant: PricingPreviewVariant }) {
  const t = useTranslations("Merchant.smartPricing.rule.plan");
  const locale = useLocale();
  const money = (m: { amount: string }) => formatPrice(m.amount, locale);
  const parts = [
    [t("metal"), money(v.metalValue)],
    [t("labor"), money(v.labor)],
    [t("stone"), money(v.stone)],
    [t("markup", { percent: formatDecimal(v.markupPercent, locale) }), money(v.markup)],
  ];
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="text-muted-foreground">
          {t("weight", { weight: formatGrams(v.weightGrams, locale), fineness: v.fineness })}
          {v.size && ` · ${t("size", { size: v.size })}`}
        </span>
        <span className="inline-flex items-center gap-2 tabular-nums">
          <span className="sr-only">{t("now")}</span>
          {money(v.current)}
          <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
          <span className="sr-only">{t("new")}</span>
          <strong>{money(v.price)}</strong>
        </span>
      </summary>
      <div className="flex flex-col gap-1 rounded-md bg-muted p-3">
        <dl className="flex max-w-md flex-col">
          {parts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-1">
              <dt>{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {(v.minPrice || v.maxPrice) && (
          <p className="tabular-nums">
            {v.minPrice && t("min", { price: formatPrice(v.minPrice, locale) })}
            {v.minPrice && v.maxPrice && " · "}
            {v.maxPrice && t("max", { price: formatPrice(v.maxPrice, locale) })}
          </p>
        )}
        {v.clamped && <p>{t(`clamped.${v.clamped}`)}</p>}
        {v.pricingMode === "FIXED" && <p>{t("wasFixed")}</p>}
        <p className="text-xs text-muted-foreground">
          {t("basis", { price: money(v.gramPrice), date: dayLabel(v.quoteDate) })}
        </p>
      </div>
    </details>
  );
}
