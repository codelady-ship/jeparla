"use client";

import { Pause, Play } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { sendJson } from "@/lib/merchant/client";
import { dayLabel } from "@/lib/merchant/smart-pricing";
import { formatDecimal, formatPrice } from "@/lib/money";
import { notices } from "@/lib/notice";
import type { Campaign, CampaignStatus } from "@/types/smart-pricing";
import { useErrorText } from "./use-error-text";

const VARIANT: Record<CampaignStatus, "default" | "gold" | "secondary" | "outline"> = {
  RUNNING: "default",
  SCHEDULED: "gold",
  PAUSED: "secondary",
  ENDED: "outline",
};

/** The store's discounts; the terms never change, the seller stops one and starts another. */
export function CampaignList({
  campaigns,
  names,
}: {
  campaigns: Campaign[];
  names: Map<number, string>;
}) {
  const t = useTranslations("Merchant.smartPricing.campaigns");
  const open = campaigns.filter((c) => c.status !== "ENDED");
  const ended = campaigns.filter((c) => c.status === "ENDED");
  const list = (items: Campaign[]) => (
    <ul className="flex flex-col gap-3">
      {items.map((c) => (
        <li key={c.id}>
          <CampaignCard campaign={c} names={names} />
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-labelledby="pricing-campaigns" className="flex flex-col gap-3">
      <h2 id="pricing-campaigns" className="text-2xl">
        {t("title")}
      </h2>
      {open.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        list(open)
      )}
      {ended.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center rounded-md text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            {t("ended", { count: ended.length })}
          </summary>
          {list(ended)}
        </details>
      )}
    </section>
  );
}

function CampaignCard({ campaign: c, names }: { campaign: Campaign; names: Map<number, string> }) {
  const t = useTranslations("Merchant.smartPricing.campaigns");
  const locale = useLocale();
  const errorText = useErrorText();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const amount =
    c.discountType === "PERCENT"
      ? `${formatDecimal(c.discountValue, locale)}%`
      : formatPrice(c.discountValue, locale);
  const floor =
    c.floorType === "METAL_PERCENT"
      ? t("floorMetal", { percent: formatDecimal(c.floorValue, locale) })
      : t("floorFixed", { price: formatPrice(c.floorValue, locale) });
  const known = c.productIds.map((id) => names.get(id)).filter((n) => n !== undefined);
  const action = c.status === "PAUSED" ? "resume" : "pause";
  const Icon = action === "pause" ? Pause : Play;

  async function change() {
    setBusy(true);
    setError(undefined);
    const result = await sendJson<Campaign>(
      "POST",
      `/api/merchant/campaigns/${c.id}/${action}`,
      {},
    );
    setBusy(false);
    if (!result.ok) return setError(result.errors.form ?? "server");
    notices.show(t(`${action}d`, { name: c.name }));
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-sans text-base font-semibold break-words">{c.name}</h3>
          <Badge variant={VARIANT[c.status]}>{t(`status.${c.status}`)}</Badge>
        </div>
        <p>
          {t(c.kind === "DAILY_DECREASE" ? "terms.daily" : "terms.same", { amount })} {floor}
        </p>
        <p className="text-muted-foreground tabular-nums">
          {dayLabel(c.startsOn)} - {dayLabel(c.endsOn)}
        </p>
        <p className="text-muted-foreground">
          {t("products", { count: c.productIds.length })}
          {known.length > 0 && `: ${known.slice(0, 3).join(", ")}${known.length > 3 ? "..." : ""}`}
        </p>
        {error && (
          <p role="alert" className="text-destructive">
            {errorText(error)}
          </p>
        )}
      </div>
      {c.status !== "ENDED" && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={busy}
          aria-label={t(`${action}Named`, { name: c.name })}
          className="shrink-0 self-start"
          onClick={() => void change()}
        >
          <Icon aria-hidden />
          {t(action)}
        </Button>
      )}
    </div>
  );
}
