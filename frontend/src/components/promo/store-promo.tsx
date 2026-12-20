"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { MerchantPromo } from "@/types/promo";
import { useSend } from "./use-send";

/** The seller's promo code forms (#399): the store's own discount, and entering a customer's code. */
export function StorePromoForms({ promo }: { promo: MerchantPromo }) {
  const t = useTranslations("Promo.store");
  const id = useId();
  const settings = useSend();
  const entry = useSend();
  const [enabled, setEnabled] = useState(promo.enabled);
  const [saved, setSaved] = useState(false);
  const [entered, setEntered] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaved(false);
    const percent = Number(new FormData(e.currentTarget).get("percent"));
    setSaved(await settings.send("/api/merchant/promo", "PUT", { percent, enabled }));
  }

  async function enter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const code = String(data.get("code"));
    setEntered(null);
    const ok = await entry.send("/api/merchant/promo/uses", "POST", {
      code,
      influencerCode: String(data.get("influencer")).trim() || null,
    });
    if (!ok) return;
    setEntered(code);
    form.reset();
  }

  const box = "flex flex-col gap-4 rounded-lg border p-5";
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <form onSubmit={save} aria-labelledby={`${id}-settings`} className={box}>
        <h2 id={`${id}-settings`} className="text-xl">
          {t("settings")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("settingsHint")}</p>
        <div className="flex items-center gap-3">
          <Switch
            checked={enabled}
            onCheckedChange={setEnabled}
            aria-labelledby={`${id}-enabled`}
          />
          <span id={`${id}-enabled`} className="text-sm font-medium">
            {t("enabled")}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-percent`}>{t("percent")}</Label>
          <Input
            id={`${id}-percent`}
            name="percent"
            type="number"
            inputMode="numeric"
            min={1}
            max={90}
            step={1}
            required
            defaultValue={promo.percent ?? ""}
            className="h-11 max-w-32"
          />
        </div>
        {settings.error && (
          <p role="alert" className="text-sm text-destructive">
            {settings.error}
          </p>
        )}
        <p role="status" className="text-sm empty:hidden">
          {saved && t("saved")}
        </p>
        <Button type="submit" disabled={settings.busy} className="h-11 self-start">
          {t("save")}
        </Button>
      </form>

      <form onSubmit={enter} aria-labelledby={`${id}-enter`} className={box}>
        <h2 id={`${id}-enter`} className="text-xl">
          {t("enterTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("enterHint")}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-code`}>{t("code")}</Label>
          <Input
            id={`${id}-code`}
            name="code"
            required
            maxLength={30}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="JP-XXXXXXXX"
            className="h-11 font-mono"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-influencer`}>{t("influencer")}</Label>
          <Input
            id={`${id}-influencer`}
            name="influencer"
            maxLength={30}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="INF-XXXXXX"
            className="h-11 font-mono"
          />
        </div>
        {entry.error && (
          <p role="alert" className="text-sm text-destructive">
            {entry.error}
          </p>
        )}
        <p role="status" className="text-sm font-medium empty:hidden">
          {entered && t("entered", { code: entered })}
        </p>
        <Button type="submit" disabled={entry.busy} className="h-11 self-start">
          {t("enter")}
        </Button>
      </form>
    </div>
  );
}
