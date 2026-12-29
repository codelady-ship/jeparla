"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isMessage } from "@/lib/api/problem";
import { sendJson } from "@/lib/merchant/client";
import { notices } from "@/lib/notice";
import type { AiModel, ModelChoice } from "@/types/ai";
import { ModelPicker } from "./model-picker";

/**
 * The store's own AI models (#496): the seller picks any number of the library (#582) and the
 * photos of the store's products are prepared on them, in turn. Shown with and without an AI
 * provider: without one the team works from this choice.
 */
export function StoreModelsCard({
  models,
  initial,
  unsaved = false,
  onSaved,
}: {
  models: ModelChoice[];
  initial: number[];
  /** The last screen of the sign-up (#582): `initial` was picked there, but the API did not keep it. */
  unsaved?: boolean;
  onSaved?: () => void;
}) {
  const t = useTranslations("Merchant.profile.storeModels");
  const [picked, setPicked] = useState<number[]>(initial);
  const [saved, setSaved] = useState<number[]>(unsaved ? [] : initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(unsaved ? t("errors.unsaved") : null);
  const changed = picked.join() !== saved.join();

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await sendJson<AiModel[]>("PUT", "/api/merchant/ai/store-models", {
      modelIds: picked,
    });
    setBusy(false);
    if (!result.ok) {
      const code = result.errors.form ?? "server";
      const key = `errors.${code.replace(/^ai\./, "")}` as "errors.server";
      // The backend's own sentence (already in the page language) is shown as it is.
      setError(isMessage(code) ? code : t(t.has(key) ? key : "errors.server"));
      return;
    }
    const ids = result.data.map((m) => m.id);
    setPicked(ids);
    setSaved(ids);
    notices.show(t("saved"));
    onSaved?.();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{t("title")}</CardTitle>
        <CardDescription>{t("hint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ModelPicker
          models={models}
          picked={picked}
          onChange={(ids) => {
            setError(null);
            setPicked(ids);
          }}
          title={t("title")}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div>
          <Button type="button" className="max-sm:h-11" onClick={save} disabled={busy || !changed}>
            {busy && <Loader2 aria-hidden className="animate-spin" />}
            {t("save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
