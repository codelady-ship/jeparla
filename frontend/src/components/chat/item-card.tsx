"use client";

import {
  Check,
  Clock,
  ImageOff,
  ImagePlus,
  Loader2,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  isComplete,
  missingFields,
  type AskField,
  type ChatItem,
  type ChatPhoto,
  type ChatState,
} from "@/lib/merchant/chat/machine";
import type { ChatOptions } from "@/lib/merchant/chat/understand";
import { formatGrams, formatPrice } from "@/lib/money";
import { cn } from "cn";

/** A photo of the chat, or a plain tile when this phone no longer has it. */
export function PhotoThumb({
  url,
  alt,
  missing,
  photo,
  className,
}: {
  url?: string;
  alt: string;
  /** Said instead of an empty tile when the photo is not kept any more. */
  missing?: string;
  photo?: ChatPhoto;
  className?: string;
}) {
  return (
    <span className={cn("relative block overflow-hidden rounded-lg border bg-muted", className)}>
      {url && (
        // A local object URL or a private 15-minute link: not for the image optimizer or any cache.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={alt} className="size-full object-cover" />
      )}
      {!url && missing && (
        <span className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff aria-hidden className="size-5" />
          <span className="sr-only">{missing}</span>
        </span>
      )}
      {photo?.upload === "sending" && (
        <span className="absolute inset-0 flex items-center justify-center bg-background/50">
          <Loader2 aria-hidden className="size-5 animate-spin text-foreground" />
        </span>
      )}
    </span>
  );
}

/** What a value reads like; null when it is not known. */
export function useFieldText(options: ChatOptions) {
  const t = useTranslations("Chat");
  const tm = useTranslations("Product.metal");
  const locale = useLocale();
  return (item: ChatItem, field: AskField | "size"): string | null => {
    const v = item.values;
    switch (field) {
      case "category":
        return options.categories.find((c) => c.value === v.category)?.label ?? null;
      case "metal":
        return v.metal ? tm(v.metal) : v.kind === "FASHION" ? t("fashionKind") : null;
      case "material":
        return options.materials.find((m) => m.value === v.material)?.label ?? null;
      case "fineness":
        return options.finenesses.find((f) => f.value === v.fineness)?.label ?? null;
      case "weight":
        return v.weight ? formatGrams(v.weight, locale) : null;
      case "price":
        return v.price ? formatPrice(v.price, locale) : null;
      case "photo":
        return item.photos.length ? String(item.photos.length) : null;
      default:
        return v[field] || null;
    }
  };
}

/** What the bot understood about one piece. Every value is a button: tap it to change it. */
export function ItemCard({
  item,
  state,
  options,
  urlOf,
  locked,
  onEdit,
  onRemove,
  onAddPhoto,
}: {
  item: ChatItem;
  state: ChatState;
  options: ChatOptions;
  urlOf: (key: string) => string | undefined;
  locked: boolean;
  onEdit: (field: AskField) => void;
  onRemove: () => void;
  onAddPhoto: () => void;
}) {
  const t = useTranslations("Chat");
  const text = useFieldText(options);
  const kind = options.sellerKind === "MIXED" ? item.values.kind : options.sellerKind;
  const missing = missingFields(item, options);
  const fields: (AskField | "size")[] = [
    "category",
    ...(kind === "FASHION" ? (["material"] as const) : (["metal", "fineness"] as const)),
    ...(kind === "FASHION" && !item.values.weight ? [] : (["weight"] as const)),
    "price",
    ...(item.values.size ? (["size"] as const) : []),
  ];
  const editable = !item.sent && !locked;
  const uploading = item.photos.some((k) => state.photos[k]?.upload === "sending");
  const done = isComplete(state, item, options);

  const value = (field: AskField | "size", className?: string) => {
    const shown = text(item, field);
    const label = t(`field.${field}`);
    const inner = (
      <>
        {/* The space keeps label and value apart for speech control. */}
        <span className="text-xs text-muted-foreground">{label}</span>{" "}
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("min-w-0 break-words", shown ? "font-medium" : "text-gold-text")}>
            {shown ?? t("card.missing")}
          </span>
          {editable && field !== "size" && (
            <Pencil aria-hidden className="size-3 shrink-0 text-muted-foreground" />
          )}
        </span>
      </>
    );
    const box = cn("flex min-h-11 min-w-0 flex-col justify-center rounded-lg px-2 py-1", className);
    // The size is not asked for; it is corrected by writing "ölçü 17".
    if (!editable || field === "size")
      return (
        <div key={field} className={box}>
          {inner}
        </div>
      );
    return (
      <button
        key={field}
        type="button"
        onClick={() => onEdit(field)}
        aria-label={t("card.edit", { field: label, value: shown ?? t("card.missing") })}
        className={cn(
          box,
          "text-left transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
        )}
      >
        {inner}
      </button>
    );
  };

  return (
    <article aria-label={item.values.name || t("card.title")} className="-mx-1 flex flex-col gap-1">
      <div className="flex items-center gap-2 px-1 pt-1">
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          {item.photos.map((key, i) => (
            <PhotoThumb
              key={key}
              url={urlOf(key)}
              photo={state.photos[key]}
              alt={t("photo.alt", { n: i + 1 })}
              className="size-16 shrink-0"
            />
          ))}
          {editable && (
            <Button
              type="button"
              variant="outline"
              aria-label={t("card.addPhoto")}
              onClick={onAddPhoto}
              className="size-16 shrink-0 border-dashed p-0"
            >
              <ImagePlus aria-hidden className="size-5" />
            </Button>
          )}
        </div>
        {editable && (
          <Button
            type="button"
            variant="ghost"
            aria-label={t("card.remove")}
            onClick={onRemove}
            className="size-11 shrink-0 rounded-full p-0 text-muted-foreground"
          >
            <Trash2 aria-hidden className="size-4.5" />
          </Button>
        )}
      </div>
      {value("name")}
      <div className="grid grid-cols-2">{fields.map((f) => value(f))}</div>
      <p
        className={cn(
          "flex items-center gap-1.5 px-2 pb-1 text-xs font-medium",
          item.sent || done ? "text-success" : "text-muted-foreground",
        )}
      >
        {item.sent || done ? (
          <Check aria-hidden className="size-3.5" />
        ) : uploading && missing.length === 0 ? (
          <Loader2 aria-hidden className="size-3.5 animate-spin" />
        ) : (
          <Clock aria-hidden className="size-3.5" />
        )}
        {item.sent
          ? t("card.sent")
          : done
            ? t("card.complete")
            : uploading && missing.length === 0
              ? t("card.uploading")
              : t("card.incomplete")}
      </p>
    </article>
  );
}

/** The photos of one message, with "send again" on those that did not go. */
export function MessagePhotos({
  keys,
  state,
  urlOf,
  hasFile,
  onRetry,
}: {
  keys: string[];
  state: ChatState;
  urlOf: (key: string) => string | undefined;
  hasFile: (key: string) => boolean;
  onRetry: (key: string) => void;
}) {
  const t = useTranslations("Chat.photo");
  return (
    <div className={cn("-mx-2 grid gap-1", keys.length > 1 && "grid-cols-2")}>
      {keys.map((key, i) => {
        const failed = state.photos[key]?.upload === "failed";
        return (
          <div key={key} className="flex flex-col gap-1">
            <PhotoThumb
              url={urlOf(key)}
              photo={state.photos[key]}
              alt={t("alt", { n: i + 1 })}
              className={cn(keys.length > 1 ? "size-28 sm:size-36" : "h-52 w-52 sm:h-64 sm:w-64")}
            />
            {failed && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onRetry(key)}
                className="h-11 text-foreground"
              >
                <RotateCcw aria-hidden />
                <span className="sr-only">{t("failed")}. </span>
                {hasFile(key) ? t("retry") : t("again")}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
