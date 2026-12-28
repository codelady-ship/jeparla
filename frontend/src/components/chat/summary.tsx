"use client";

import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  isComplete,
  missingFields,
  openItems,
  photoOpen,
  type ChatItem,
  type ChatState,
} from "@/lib/merchant/chat/machine";
import type { ChatOptions } from "@/lib/merchant/chat/understand";
import { PhotoThumb, useFieldText } from "./item-card";
import { useErrorText } from "./use-error-text";

/** One line about a piece: what is known, and what it still lacks. */
export function useItemLines(state: ChatState, options: ChatOptions) {
  const t = useTranslations("Chat");
  const fieldText = useFieldText(options);
  return {
    details: (item: ChatItem) =>
      (
        [
          "category",
          item.values.metal ? "metal" : "material",
          "fineness",
          "weight",
          "price",
        ] as const
      )
        .map((f) => fieldText(item, f))
        .filter(Boolean)
        .join(", "),
    why: (item: ChatItem): string => {
      const fields = missingFields(item, options);
      if (fields.length > 0)
        return t("summary.needs", {
          fields: fields.map((f) => t(`field.${f}`).toLocaleLowerCase()).join(", "),
        });
      const photos = item.photos.map((k) => state.photos[k]);
      return t(
        photos.some((p) => p?.upload === "failed" || photoOpen(p))
          ? "summary.photoFailed"
          : "summary.uploading",
      );
    },
  };
}

/** The list before sending: what goes to review now, and what still misses something. */
export function Summary({
  state,
  options,
  urlOf,
  progress,
  onSend,
  onFill,
}: {
  state: ChatState;
  options: ChatOptions;
  urlOf: (key: string) => string | undefined;
  progress: { done: number; total: number } | null;
  onSend: (notPrecious: boolean) => void;
  onFill: () => void;
}) {
  const t = useTranslations("Chat");
  const errorText = useErrorText();
  // The details are what will be sent, so a wrong value is seen here and not only on the card above.
  const { details, why } = useItemLines(state, options);
  const id = useId();
  const [ticked, setTicked] = useState(false);
  const [warned, setWarned] = useState(false);
  const items = openItems(state);
  const ready = items.filter((i) => isComplete(state, i, options));
  const rest = items.filter((i) => !ready.includes(i));
  const fashion = ready.some(
    (i) => (options.sellerKind === "MIXED" ? i.values.kind : options.sellerKind) === "FASHION",
  );
  const lacking = rest.some((i) => missingFields(i, options).length > 0);

  const row = (item: ChatItem, complete: boolean) => (
    <li key={item.id} className="flex items-center gap-3">
      <PhotoThumb url={urlOf(item.photos[0])} alt="" className="size-12 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{item.values.name || t("card.title")}</span>
        <span className="text-sm text-muted-foreground">{details(item)}</span>
        {!complete && <span className="text-sm text-muted-foreground">{why(item)}</span>}
        {item.error && (
          <span className="text-sm text-destructive">
            {t("error.notSent", { reason: errorText(item.error) })}
          </span>
        )}
      </span>
      {complete ? (
        <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" />
      ) : (
        <AlertCircle aria-hidden className="size-5 shrink-0 text-gold-text" />
      )}
    </li>
  );

  return (
    <div className="flex flex-col gap-3 py-1">
      <h2 className="text-xl">{t("summary.title")}</h2>
      {ready.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{t("summary.complete", { count: ready.length })}</h3>
          <ul className="flex flex-col gap-2">{ready.map((i) => row(i, true))}</ul>
        </section>
      )}
      {rest.length > 0 && (
        <section className="flex flex-col gap-2 border-t pt-3 first-of-type:border-0 first-of-type:pt-0">
          <h3 className="text-sm font-medium">{t("summary.incomplete", { count: rest.length })}</h3>
          <ul className="flex flex-col gap-2">{rest.map((i) => row(i, false))}</ul>
          {ready.length > 0 && <p className="text-sm text-muted-foreground">{t("summary.stay")}</p>}
        </section>
      )}
      {fashion && (
        <div className="flex flex-col gap-1">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm">
            <input
              type="checkbox"
              checked={ticked}
              onChange={(e) => setTicked(e.target.checked)}
              aria-invalid={warned && !ticked ? true : undefined}
              aria-describedby={warned && !ticked ? `${id}-tick` : undefined}
              className="mt-0.5 size-5 shrink-0 accent-primary"
            />
            {t("summary.notPrecious")}
          </label>
          {warned && !ticked && (
            <p id={`${id}-tick`} role="alert" className="text-sm text-destructive">
              {t("summary.notPreciousNeeded")}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-col gap-2">
        {ready.length > 0 && (
          <Button
            type="button"
            disabled={progress !== null}
            onClick={() => {
              if (fashion && !ticked) return setWarned(true);
              onSend(ticked);
            }}
            className="h-12 text-base"
          >
            {progress && <Loader2 aria-hidden className="animate-spin" />}
            {progress ? t("summary.sending", progress) : t("summary.send", { count: ready.length })}
          </Button>
        )}
        {lacking && !progress && (
          <Button type="button" variant="outline" onClick={onFill} className="h-12 text-base">
            {t("summary.fill")}
          </Button>
        )}
      </div>
    </div>
  );
}
