"use client";

import { Copy } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/routing";
import { sendJson } from "@/lib/merchant/client";
import { notices } from "@/lib/notice";
import type { StorePrompt } from "@/types/contact-prompts";
import { useErrorText } from "./pricing/use-error-text";

/** What buyers choose in the guided WhatsApp message, and the store's ready reply to each question (#361). */
export function StoreReplies({ initial }: { initial: StorePrompt[] }) {
  const t = useTranslations("Merchant.replies");
  return (
    <section aria-labelledby="replies" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="replies" className="text-2xl">
          {t("title")}
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <ul className="grid gap-4 lg:grid-cols-2">
        {initial.map((p) => (
          <li key={p.id}>
            <Reply prompt={p} />
          </li>
        ))}
      </ul>
      {/* Advice, no numbers: what a store sells after a chat is not known here. */}
      <div className="flex flex-col gap-2 rounded-lg bg-muted p-4 text-sm">
        <h3 className="font-sans text-base font-semibold">{t("tipsTitle")}</h3>
        <ul className="list-disc pl-5">
          <li>{t("tip1")}</li>
          <li>{t("tip2")}</li>
          <li>{t("tip3")}</li>
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">{t("privacy")}</p>
    </section>
  );
}

function Reply({ prompt: p }: { prompt: StorePrompt }) {
  const t = useTranslations("Merchant.replies");
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const suggestion = p.suggestion[locale] || p.suggestion.az;
  const [own, setOwn] = useState(p.reply);
  const [text, setText] = useState(p.reply ?? suggestion);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const title = p.title[locale] || p.title.az;

  /** An empty reply brings the suggestion back. */
  async function save(reply: string) {
    setBusy(true);
    setError(undefined);
    const result = await sendJson("PUT", `/api/merchant/contact-prompts/${p.id}/reply`, { reply });
    setBusy(false);
    if (!result.ok) return setError(result.errors.reply ?? result.errors.form ?? "server");
    const saved = reply.trim();
    setOwn(saved || null);
    setText(saved || suggestion);
    notices.show(t("saved"));
  }

  return (
    <div className="flex h-full flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-sans text-base font-semibold">{title}</h3>
        <span className="text-sm text-muted-foreground tabular-nums">
          {p.clicks > 0 ? t("clicks", { count: p.clicks }) : t("none")}
        </span>
      </div>
      {p.answers.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm">
          {p.answers.map((a, i) => (
            <li key={i} className="rounded-full border px-3 py-1 tabular-nums">
              {a.label[locale] || a.label.az}: <strong>{a.clicks}</strong>
            </li>
          ))}
        </ul>
      )}
      <textarea
        aria-label={t("reply", { question: title })}
        aria-describedby={`reply-hint-${p.id}`}
        rows={3}
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-lg border border-input bg-background p-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
      />
      <p id={`reply-hint-${p.id}`} className="text-xs text-muted-foreground">
        {t(own === null ? "suggested" : "own")}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {errorText(error)}
        </p>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        <Button
          type="button"
          className="pointer-coarse:h-11"
          disabled={busy || !text.trim() || text.trim() === (own ?? suggestion)}
          onClick={() => void save(text)}
        >
          {t("save")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="pointer-coarse:h-11"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => notices.show(t("copied")),
              () => notices.show(t("copyFailed")),
            )
          }
        >
          <Copy aria-hidden />
          {t("copy")}
        </Button>
        {own !== null && (
          <Button
            type="button"
            variant="ghost"
            className="pointer-coarse:h-11"
            disabled={busy}
            onClick={() => void save("")}
          >
            {t("back")}
          </Button>
        )}
      </div>
    </div>
  );
}
