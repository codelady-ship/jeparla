"use client";

import { useLocale, useTranslations } from "next-intl";
import { Fragment, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { bakuDay, dayLabel } from "@/lib/merchant/chat/day";
import type { KeptMessage } from "@/lib/merchant/chat/log";
import type { CatalogNews } from "@/lib/merchant/chat/machine";
import type { Line, Stop } from "@/lib/merchant/chat/stop";
import type { ChatOptions, ChatValues } from "@/lib/merchant/chat/understand";
import { formatGrams, formatPrice } from "@/lib/money";
import { bakuDateTime } from "@/lib/merchant/intake";
import { Bubble } from "./frame";
import { PhotoThumb } from "./item-card";

/** Between two days of the chat. */
export function DayLine({ at }: { at: string }) {
  return (
    <p className="flex items-center gap-3 py-2 text-xs text-muted-foreground tabular-nums before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
      <time dateTime={bakuDay(at)}>{dayLabel(at)}</time>
    </p>
  );
}

/** Each message with a line above the first one of its day. */
export function byDay<T extends { id: string; at: string }>(
  messages: T[],
  render: (m: T, index: number) => ReactNode,
) {
  return messages.map((m, i) => (
    <Fragment key={m.id}>
      {(i === 0 || bakuDay(messages[i - 1].at) !== bakuDay(m.at)) && <DayLine at={m.at} />}
      {render(m, i)}
    </Fragment>
  ));
}

/** What the bot said, in the language of whoever reads it; null for a line this version of the site does not know. */
function useLine() {
  const t = useTranslations("Chat.say");
  return (line: Line): string | null =>
    t.has(line.say as never) ? t(line.say as never, (line.params ?? {}) as never) : null;
}

/** Where the chat stopped (#632): what went to review, what is unfinished and what it lacks, the open question. */
export function StopCard({
  stop,
  brief,
  onGoOn,
}: {
  stop: Stop;
  /** In a list: only what is open, the first pieces of it. */
  brief?: boolean;
  onGoOn?: () => void;
}) {
  const t = useTranslations("Chat");
  const line = useLine();
  const question = stop.question && line(stop.question);
  const shown = brief ? stop.open.slice(0, 3) : stop.open;
  return (
    <div className="flex flex-col gap-2 py-1">
      {!brief && (
        <div className="flex flex-col">
          <h2 className="text-xl">{t("stop.title")}</h2>
          <p className="text-xs text-muted-foreground tabular-nums">{bakuDateTime(stop.at)}</p>
        </div>
      )}
      {!brief && stop.sent > 0 && <p>{t("stop.sent", { count: stop.sent })}</p>}
      {stop.open.length > 0 ? (
        <>
          <p className="font-medium">{t("stop.open", { count: stop.open.length })}</p>
          <ul className="flex flex-col divide-y border-y">
            {shown.map((item, i) => (
              <li key={i} className="flex flex-col py-2">
                <span className="font-medium break-words">{item.name || t("card.title")}</span>
                <span className="text-sm text-muted-foreground">
                  {item.missing.length > 0
                    ? t("summary.needs", {
                        fields: item.missing
                          .map((f) => t(`field.${f}`).toLocaleLowerCase())
                          .join(", "),
                      })
                    : t("stop.ready")}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        !question && <p>{t("stop.nothing")}</p>
      )}
      {question && (
        <p>
          <span className="text-sm text-muted-foreground">{t("stop.question")}</span> {question}
        </p>
      )}
      {onGoOn && (
        <Button type="button" variant="gold" onClick={onGoOn} className="h-12 text-base">
          {t("stop.goOn")}
        </Button>
      )}
    </div>
  );
}

/** Kept messages as they were written, to read only: earlier ones of the seller, and all of them for an admin. */
export function KeptMessages({
  messages,
  options,
  urlOf,
  mine,
}: {
  messages: KeptMessage[];
  options: ChatOptions;
  urlOf: (key: string) => string | undefined;
  /** Who the seller's messages are from, read aloud before them. */
  mine: string;
}) {
  const t = useTranslations("Chat");
  const tm = useTranslations("Product.metal");
  const line = useLine();
  const locale = useLocale();

  const photos = (keys: string[]) =>
    keys.length > 0 && (
      <span className="flex flex-wrap gap-1.5">
        {keys.map((key, i) => (
          <PhotoThumb
            key={key}
            url={urlOf(key)}
            alt={t("photo.alt", { n: i + 1 })}
            missing={t("photo.gone", { n: i + 1 })}
            className="size-20"
          />
        ))}
      </span>
    );
  const details = (v: Partial<ChatValues>) =>
    [
      options.categories.find((c) => c.value === v.category)?.label,
      v.metal && tm(v.metal),
      options.finenesses.find((f) => f.value === v.fineness)?.label,
      options.materials.find((m) => m.value === v.material)?.label,
      v.weight && formatGrams(v.weight, locale),
      v.price && formatPrice(v.price, locale),
      v.size && `${t("field.size")} ${v.size}`,
    ]
      .filter(Boolean)
      .join(", ");
  const news = (n: CatalogNews) => {
    switch (n.state) {
      case "ready":
        return t("news.readyNoLink", { count: n.approved });
      case "partly":
        return t("news.partly", { approved: n.approved, waiting: n.waiting });
      case "waiting":
        return t("news.waiting", { count: n.waiting });
      case "returned":
        return t("news.returned", { count: n.returned });
      default:
        return t("news.rejected");
    }
  };
  const bot = ({ content }: KeptMessage): ReactNode => {
    if ("say" in content) {
      const text = line(content);
      return (
        text && (
          <>
            {content.photo && urlOf(content.photo) && photos([content.photo])}
            <p>{text}</p>
          </>
        )
      );
    }
    if ("card" in content)
      return (
        <>
          <p className="text-xs text-muted-foreground">{t("stop.noted")}</p>
          {photos(content.photos ?? [])}
          <p className="font-medium break-words">{content.values?.name || t("card.title")}</p>
          <p className="text-sm break-words">{details(content.values ?? {})}</p>
        </>
      );
    if ("list" in content) return <p>{t("stop.list", content.list)}</p>;
    if ("closing" in content)
      return (
        <>
          <p>{t("closing.sent", { count: content.closing.count })}</p>
          {Boolean(content.closing.left) && (
            <p>{t("summary.incomplete", { count: content.closing.left! })}</p>
          )}
        </>
      );
    if ("news" in content) return <p>{news(content.news)}</p>;
    if ("resume" in content) return <StopCard stop={content.resume} />;
    return null;
  };

  return byDay(messages, (m) => {
    if (m.from === "SELLER") {
      const said = m.content as { text?: string; photos?: string[] };
      return (
        <Bubble mine who={mine} at={m.at}>
          {photos(said.photos ?? [])}
          {/* Plain text: React escapes it, nothing the seller wrote becomes markup. */}
          {said.text && <p className="break-words whitespace-pre-wrap">{said.text}</p>}
        </Bubble>
      );
    }
    const body = bot(m);
    return (
      body && (
        <Bubble who={t("bot")} at={m.at} wide={"resume" in m.content || "card" in m.content}>
          {body}
        </Bubble>
      )
    );
  });
}
