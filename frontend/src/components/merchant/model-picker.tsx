"use client";

import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ModelChoice } from "@/types/ai";
import { cn } from "cn";

/** Models on one page of the picker: two rows of two beside a form, one row of four in a wide card. */
export const MODELS_PER_PAGE = 4;

/**
 * AI models as square cards with a tick (#582): any number can be picked, also all at once. Only
 * the shown page is in the document, so the photos of the other pages are not downloaded. The
 * caller keeps the picked ids, in the order they were picked.
 */
export function ModelPicker({
  models,
  picked,
  onChange,
  title,
}: {
  models: ModelChoice[];
  picked: number[];
  onChange: (ids: number[]) => void;
  /** Names the group for screen readers. */
  title: string;
}) {
  const t = useTranslations("Merchant.profile.storeModels.picker");
  const id = useId();
  const [page, setPage] = useState(0);
  const pages = Math.ceil(models.length / MODELS_PER_PAGE);
  const shown = models.slice(page * MODELS_PER_PAGE, (page + 1) * MODELS_PER_PAGE);
  // Empty places keep the arrows still on a shorter last page.
  const gaps = pages > 1 ? MODELS_PER_PAGE - shown.length : 0;
  const count = models.filter((m) => picked.includes(m.id)).length;

  const toggle = (model: number) =>
    onChange(picked.includes(model) ? picked.filter((m) => m !== model) : [...picked, model]);
  const all = () =>
    onChange([...picked, ...models.map((m) => m.id).filter((m) => !picked.includes(m))]);

  return (
    <div className="@container flex max-w-3xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${id}-count`} className="text-sm text-muted-foreground" aria-live="polite">
          {t("count", { count, total: models.length })}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-sm:h-11"
            onClick={all}
            disabled={count === models.length}
          >
            {t("all")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-sm:h-11"
            onClick={() => onChange([])}
            disabled={count === 0}
          >
            {t("clear")}
          </Button>
        </div>
      </div>
      <fieldset aria-describedby={`${id}-count`}>
        <legend className="sr-only">{title}</legend>
        <div className="grid grid-cols-2 gap-3 @lg:grid-cols-4">
          {shown.map((model) => {
            const on = picked.includes(model.id);
            return (
              <label
                key={model.id}
                className="flex cursor-pointer flex-col gap-1.5 rounded-lg border bg-card p-1.5 has-checked:border-gold has-checked:ring-2 has-checked:ring-gold/40 has-focus-visible:ring-2 has-focus-visible:ring-ring"
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(model.id)}
                  className="sr-only"
                />
                <span className="relative aspect-square overflow-hidden rounded-md bg-muted">
                  {model.imageUrl && (
                    <Image
                      src={model.imageUrl}
                      alt=""
                      fill
                      sizes="(min-width: 640px) 11rem, 45vw"
                      className="object-cover object-top"
                      // The image optimizer refuses a local storage (development, CI).
                      unoptimized={model.imageUrl.startsWith("http://localhost")}
                    />
                  )}
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-md border",
                      on ? "border-gold bg-gold text-on-gold" : "border-foreground/60 bg-card/90",
                    )}
                  >
                    {on && <Check className="size-5" strokeWidth={3} />}
                  </span>
                </span>
                <span className="truncate px-1 text-sm font-medium">{model.name}</span>
              </label>
            );
          })}
          {Array.from({ length: gaps }, (_, i) => (
            <span key={`gap-${i}`} aria-hidden className="invisible flex flex-col gap-1.5 p-1.5">
              <span className="aspect-square" />
              <span className="text-sm">.</span>
            </span>
          ))}
        </div>
      </fieldset>
      {pages > 1 && (
        <nav aria-label={t("pages")} className="flex items-center justify-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={t("prev")}
            onClick={() => setPage((page + pages - 1) % pages)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span aria-hidden className="flex items-center gap-2">
            {Array.from({ length: pages }, (_, i) => (
              <span
                key={i}
                className={cn("size-2 rounded-full", i === page ? "bg-gold" : "bg-border")}
              />
            ))}
          </span>
          <p className="sr-only" aria-live="polite">
            {t("page", { page: page + 1, total: pages })}
          </p>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={t("next")}
            onClick={() => setPage((page + 1) % pages)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </nav>
      )}
    </div>
  );
}
