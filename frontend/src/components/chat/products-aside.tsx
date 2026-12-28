"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { isComplete, openItems, type ChatState } from "@/lib/merchant/chat/machine";
import type { ChatOptions } from "@/lib/merchant/chat/understand";
import { PhotoThumb } from "./item-card";
import { useItemLines } from "./summary";

/** Every piece of this chat beside the messages, so none gets lost above them. */
export function ProductsAside({
  state,
  options,
  urlOf,
}: {
  state: ChatState;
  options: ChatOptions;
  urlOf: (key: string) => string | undefined;
}) {
  const t = useTranslations("Chat");
  const { details, why } = useItemLines(state, options);
  const items = [...openItems(state), ...state.items.filter((i) => i.sent)];
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl">{t("aside.title")}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("aside.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {items.map((item) => {
            const done = item.sent || isComplete(state, item, options);
            const Icon = done ? CheckCircle2 : AlertCircle;
            return (
              <li key={item.id} className="flex items-start gap-3 py-3 first:pt-0">
                <PhotoThumb url={urlOf(item.photos[0])} alt="" className="size-14 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col wrap-anywhere">
                  <span className="font-medium">{item.values.name || t("card.title")}</span>
                  <span className="text-sm text-muted-foreground">{details(item)}</span>
                  <span className="text-sm text-muted-foreground">
                    {item.sent ? t("card.sent") : done ? t("stop.ready") : why(item)}
                  </span>
                </span>
                <Icon
                  aria-hidden
                  className={
                    done ? "size-5 shrink-0 text-success" : "size-5 shrink-0 text-gold-text"
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
