"use client";

import { Check, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { isMessage } from "@/lib/api/problem";
import { sendJson } from "@/lib/merchant/client";

/**
 * Asks the team for the PREMIUM plan (#397). It is a message, not a purchase: the text says
 * that the team gets in touch, and the plan stays as it is.
 */
export function PlanRequest({ requested, renew }: { requested: boolean; renew: boolean }) {
  const t = useTranslations("Merchant.plan");
  const [sent, setSent] = useState(requested);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = useRef<HTMLParagraphElement>(null);

  // The button is gone after sending: its focus goes to the answer.
  useEffect(() => {
    if (sent && !requested) done.current?.focus();
  }, [sent, requested]);

  if (sent)
    return (
      <p
        ref={done}
        tabIndex={-1}
        className="flex gap-2 rounded-md bg-muted p-3 text-sm outline-none"
      >
        <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
        {t("requested")}
      </p>
    );

  async function ask() {
    setPending(true);
    setError(null);
    const res = await sendJson("POST", "/api/merchant/plan-request", {});
    setPending(false);
    if (res.ok) return setSent(true);
    const form = res.errors.form;
    setError(form && isMessage(form) ? form : t("failed"));
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        onClick={ask}
        disabled={pending}
        className="h-11 self-start px-4"
      >
        {pending && <Loader2 aria-hidden className="animate-spin" />}
        {renew ? t("askRenew") : t("ask")}
      </Button>
      <p className="text-xs text-muted-foreground">{t("askNote")}</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
