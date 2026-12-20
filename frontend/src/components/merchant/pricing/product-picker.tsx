"use client";

import { Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/routing";
import { filterRows } from "@/lib/merchant/filter";
import { allSelected, toggled } from "@/lib/merchant/selection";
import { formatPrice } from "@/lib/money";
import type { MerchantProductRow } from "@/types/merchant";

/** The products both tasks of the page work on: one, some or all of the store's. */
export function ProductPicker({
  rows,
  selected,
  onChange,
}: {
  rows: MerchantProductRow[];
  selected: ReadonlySet<number>;
  onChange: (next: Set<number>) => void;
}) {
  const t = useTranslations("Merchant.smartPricing.products");
  const ts = useTranslations("Merchant.status");
  const locale = useLocale() as Locale;
  const [q, setQ] = useState("");
  const shown = filterRows(rows, q, "ALL");
  const ids = shown.map((r) => r.id);
  const all = allSelected(selected, ids);

  return (
    <section aria-labelledby="pricing-products" className="flex flex-col gap-3">
      <h2 id="pricing-products" className="text-2xl">
        {t("title")}
      </h2>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-11 pl-9"
        />
      </div>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 text-sm">
        <label className="flex min-h-11 items-center gap-3 px-3">
          <input
            type="checkbox"
            checked={all}
            disabled={ids.length === 0}
            onChange={(e) => {
              const next = new Set(selected);
              for (const id of ids) {
                if (e.target.checked) next.add(id);
                else next.delete(id);
              }
              onChange(next);
            }}
            className="size-5 shrink-0 accent-primary"
          />
          {t("all", { count: shown.length })}
        </label>
        <span className="flex items-center gap-2">
          <span aria-live="polite" className="text-muted-foreground">
            {t("selected", { count: selected.size })}
          </span>
          {selected.size > 0 && (
            <Button type="button" variant="ghost" size="lg" onClick={() => onChange(new Set())}>
              {t("clear")}
            </Button>
          )}
        </span>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {t("none")}
        </p>
      ) : (
        <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border bg-card">
          {shown.map((row) => (
            <li key={row.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted">
                <input
                  type="checkbox"
                  checked={selected.has(row.id)}
                  onChange={(e) => onChange(toggled(selected, row.id, e.target.checked))}
                  className="size-5 shrink-0 accent-primary"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="line-clamp-2">{row.name[locale] || row.name.az}</span>
                  {(row.status !== "APPROVED" || row.materialKind === "FASHION") && (
                    <span className="flex flex-wrap gap-1">
                      {row.status !== "APPROVED" && (
                        <Badge variant="secondary">{ts(row.status)}</Badge>
                      )}
                      {row.materialKind === "FASHION" && (
                        <Badge variant="outline">{t("fashion")}</Badge>
                      )}
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums">
                  {row.priceFrom === null ? "—" : formatPrice(row.priceFrom, locale)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
