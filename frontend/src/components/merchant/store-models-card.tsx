"use client";

import { Check, Loader2 } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { sendJson } from "@/lib/merchant/client";
import { notices } from "@/lib/notice";
import type { AiModel } from "@/types/ai";

/** How many models a store may pick (same limit as the backend, #496). */
export const MAX_STORE_MODELS = 2;

/**
 * The store's own AI models (#496): the seller picks up to two models of the library, and the
 * first photo of every new product is made into an on-model AI image on each of them that fits
 * the product's audience. Nothing is published before the seller approves it in AI Studio.
 */
export function StoreModelsCard({ models, initial }: { models: AiModel[]; initial: number[] }) {
  const t = useTranslations("Merchant.profile.storeModels");
  const [picked, setPicked] = useState<number[]>(initial);
  const [saved, setSaved] = useState<number[]>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = picked.length >= MAX_STORE_MODELS;
  const changed = picked.join() !== saved.join();

  const toggle = (id: number) => {
    setError(null);
    setPicked((now) =>
      now.includes(id)
        ? now.filter((m) => m !== id)
        : now.length < MAX_STORE_MODELS
          ? [...now, id]
          : now,
    );
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await sendJson<AiModel[]>("PUT", "/api/merchant/ai/store-models", {
      modelIds: picked,
    });
    setBusy(false);
    if (!result.ok) {
      const code = result.errors.form;
      setError(
        code === "ai.store_models"
          ? t("errors.store_models")
          : code === "ai.model_inactive"
            ? t("errors.model_inactive")
            : t("errors.server"),
      );
      return;
    }
    const ids = result.data.map((m) => m.id);
    setPicked(ids);
    setSaved(ids);
    notices.show(t("saved"));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{t("title")}</CardTitle>
        <CardDescription id="store-models-hint">
          {t("hint", { max: MAX_STORE_MODELS })}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <fieldset aria-describedby="store-models-hint" className="flex flex-col gap-2">
          <legend className="sr-only">{t("title")}</legend>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {t("count", { count: picked.length, max: MAX_STORE_MODELS })}
          </p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {models.map((model) => {
              const on = picked.includes(model.id);
              const order = picked.indexOf(model.id) + 1;
              return (
                <label
                  key={model.id}
                  className="relative flex cursor-pointer flex-col gap-1 rounded-lg border p-1.5 has-checked:border-gold has-checked:ring-2 has-checked:ring-gold/40 has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-not-allowed has-disabled:opacity-50"
                >
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && full}
                    onChange={() => toggle(model.id)}
                    className="sr-only"
                  />
                  <span className="relative aspect-[4/5] overflow-hidden rounded-md bg-muted">
                    {model.images[0] && (
                      <Image
                        src={model.images[0].url}
                        alt=""
                        fill
                        sizes="(min-width: 640px) 20vw, 33vw"
                        className="object-cover"
                        unoptimized
                      />
                    )}
                    {on && (
                      <span
                        aria-hidden
                        className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-gold text-sm font-semibold text-on-gold"
                      >
                        {order}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-1 px-1 text-sm font-medium">
                    {on && <Check aria-hidden className="size-3.5 text-gold" />}
                    {model.name}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div>
          <Button type="button" onClick={save} disabled={busy || !changed}>
            {busy && <Loader2 aria-hidden className="animate-spin" />}
            {t("save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
