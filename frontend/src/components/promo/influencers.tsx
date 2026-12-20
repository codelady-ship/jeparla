"use client";

import { useTranslations } from "next-intl";
import { useId, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Influencer } from "@/types/promo";
import { useSend } from "./use-send";

/** Influencer codes for the admin (#399): add one, see its confirmed sales, turn it on or off. */
export function Influencers({ rows }: { rows: Influencer[] }) {
  const t = useTranslations("Promo.admin");
  const id = useId();
  const { busy, error, send } = useSend();

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = new FormData(form).get("name");
    if (await send("/api/admin/promo/influencers", "POST", { name })) form.reset();
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-56 flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{t("influencerName")}</Label>
          <Input
            id={`${id}-name`}
            name="name"
            required
            minLength={2}
            maxLength={120}
            className="h-11"
          />
        </div>
        <Button type="submit" disabled={busy} className="h-11">
          {t("addInfluencer")}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noInfluencers")}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 text-sm">
                <p className="font-medium break-words">{r.name}</p>
                <p className="font-mono">{r.code}</p>
                <p className="text-muted-foreground">
                  {t("influencerSales", { count: r.confirmed })}
                </p>
              </div>
              <Button
                variant="outline"
                disabled={busy}
                className="h-11"
                aria-label={t(r.active ? "turnOffNamed" : "turnOnNamed", { name: r.name })}
                onClick={() =>
                  send(`/api/admin/promo/influencers/${r.id}`, "PUT", { active: !r.active })
                }
              >
                {t(r.active ? "turnOff" : "turnOn")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
