"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { modelFits } from "@/lib/merchant/audience";
import type { AiModel } from "@/types/ai";
import type { ProductAudience } from "@/types/merchant";

/**
 * "Show on a model" at upload (#315): the seller picks one AI model of the library, or none.
 * With a pick, saving the product queues an on-model image of the first photo with that model;
 * it is published only after the seller approves it in AI Studio. Only models that fit the
 * product's audience are offered; a pick that stops fitting counts as none. With `auto` (the API
 * makes the image of a first photo by itself, #121) "no model" is not offered, because it would not
 * stop the image: the first fitting model is picked until the seller takes another. With the
 * store's own models (#496) the first option is "store models" instead: no pick, and the API
 * makes an image on each of them.
 */
export function TryOnModelPicker({
  models,
  audience,
  value,
  onChange,
  auto = false,
  storeModels = [],
}: {
  models: AiModel[];
  audience: ProductAudience;
  value: number | null;
  onChange: (id: number | null) => void;
  auto?: boolean;
  /** The store's own models that fit the product (#496). */
  storeModels?: AiModel[];
}) {
  const t = useTranslations("Merchant.form.tryOn");
  const offered = models.filter((m) => modelFits(audience, m.audience));
  if (offered.length === 0) return null;
  const store = storeModels.length > 0;
  const picked = offered.some((m) => m.id === value)
    ? value
    : auto && !store
      ? offered[0].id
      : null;
  const names = storeModels.map((m) => m.name).join(", ");

  const option = (id: number | null, body: ReactNode, key: string) => (
    <label
      key={key}
      className="flex cursor-pointer flex-col gap-1 rounded-lg border p-1.5 has-checked:border-gold has-checked:ring-2 has-checked:ring-gold/40 has-focus-visible:ring-2 has-focus-visible:ring-ring"
    >
      <input
        type="radio"
        name="try-on-model"
        value={id ?? ""}
        checked={picked === id}
        onChange={() => onChange(id)}
        className="sr-only"
      />
      {body}
    </label>
  );

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby="try-on-hint">
      <legend className="mb-1 font-semibold">{t("legend")}</legend>
      <p id="try-on-hint" className="text-sm text-muted-foreground">
        {store ? t("hintStore", { names }) : t(auto ? "hintAuto" : "hint")}
      </p>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {(store || !auto) &&
          option(
            null,
            <span className="flex aspect-[4/5] items-center justify-center rounded-md bg-muted p-2 text-center text-sm">
              {store ? t("store") : t("none")}
            </span>,
            "none",
          )}
        {offered.map((model) =>
          option(
            model.id,
            <>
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
              </span>
              <span className="px-1 text-sm font-medium">{model.name}</span>
            </>,
            String(model.id),
          ),
        )}
      </div>
    </fieldset>
  );
}
