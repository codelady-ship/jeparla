"use client";

import { Check, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { errorKey } from "@/lib/admin/errors";
import { isMessage } from "@/lib/api/problem";
import { sendJson } from "@/lib/merchant/client";

/** "These photos are prepared": they leave the queue; photos that came later stay in it. */
export function IntakePhotosDone({ storeId, until }: { storeId: number; until: string }) {
  const t = useTranslations("Admin.intake");
  const ta = useTranslations("Admin");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function done() {
    setBusy(true);
    setError(null);
    const res = await sendJson("POST", `/api/admin/intake/${storeId}/photos-done`, { until });
    setBusy(false);
    if (!res.ok) return setError(res.errors.form ?? "server");
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" size="lg" disabled={busy} onClick={() => void done()}>
        {busy ? <Loader2 aria-hidden className="animate-spin" /> : <Check aria-hidden />}
        {t("photosDone")}
      </Button>
      <p className="text-sm text-muted-foreground">{t("photosDoneHint")}</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {isMessage(error) ? error : ta(`errors.${errorKey(error)}`)}
        </p>
      )}
    </div>
  );
}
