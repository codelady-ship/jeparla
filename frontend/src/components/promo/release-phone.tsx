"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSend } from "./use-send";

/** Frees a number whose promo code was used by an account that is deleted (#696). */
export function ReleasePhone() {
  const t = useTranslations("Promo.admin");
  const id = useId();
  const { busy, error, send } = useSend();
  const [done, setDone] = useState(false);

  async function release(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const phone = new FormData(form).get("phone");
    setDone(false);
    if (!(await send("/api/admin/promo/phones", "POST", { phone }))) return;
    form.reset();
    setDone(true);
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={release} className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-56 flex-col gap-1.5">
          <Label htmlFor={id}>{t("releasePhone")}</Label>
          <Input
            id={id}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            required
            maxLength={30}
            placeholder="+994 50 123 45 67"
            className="h-11"
          />
        </div>
        <Button type="submit" variant="outline" disabled={busy} className="h-11">
          {t("release")}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p role="status" className="text-sm">
        {done && t("released")}
      </p>
    </div>
  );
}
