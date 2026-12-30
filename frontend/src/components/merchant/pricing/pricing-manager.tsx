"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { Locale } from "@/i18n/routing";
import type { MerchantProductRow } from "@/types/merchant";
import type { Campaign, Holiday } from "@/types/smart-pricing";
import { CampaignList } from "./campaign-list";
import { DiscountForm } from "./discount-form";
import { ProductPicker } from "./product-picker";
import { RuleForm } from "./rule-form";

/** Choose products once, then set their price rule or a daily discount (#360). */
export function PricingManager({
  rows,
  campaigns,
  holidays = [],
  today,
  initialProduct,
  initialHoliday = null,
}: {
  rows: MerchantProductRow[];
  campaigns: Campaign[];
  /** Coming holidays, the nearest first. */
  holidays?: Holiday[];
  today: string;
  /** From the product form (?product=<id>). */
  initialProduct: number | null;
  /** From the notice about a holiday (?holiday=<id>). */
  initialHoliday?: number | null;
}) {
  const t = useTranslations("Merchant.smartPricing");
  const locale = useLocale() as Locale;
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(rows.filter((r) => r.id === initialProduct).map((r) => r.id)),
  );
  const names = new Map(rows.map((r) => [r.id, r.name[locale] || r.name.az]));
  const chosen = rows.filter((r) => selected.has(r.id));

  return (
    <div className="flex flex-col gap-8">
      <ProductPicker rows={rows} selected={selected} onChange={setSelected} />
      <section
        aria-labelledby="pricing-rule"
        className="flex flex-col gap-3 rounded-lg border p-4 sm:p-5"
      >
        <h2 id="pricing-rule" className="text-2xl">
          {t("rule.title")}
        </h2>
        <RuleForm ids={chosen.map((r) => r.id)} names={names} />
      </section>
      <section
        aria-labelledby="pricing-discount"
        className="flex flex-col gap-3 rounded-lg border p-4 sm:p-5"
      >
        <h2 id="pricing-discount" className="text-2xl">
          {t("discount.title")}
        </h2>
        <DiscountForm
          products={chosen}
          names={names}
          today={today}
          holidays={holidays}
          initialHoliday={initialHoliday}
        />
      </section>
      <CampaignList campaigns={campaigns} names={names} />
    </div>
  );
}
