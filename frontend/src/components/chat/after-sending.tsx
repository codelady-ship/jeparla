"use client";

import { FileText, PartyPopper, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ShareButton } from "@/components/share/share-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { isRunning } from "@/lib/merchant/ai";
import type { CatalogNews } from "@/lib/merchant/chat/machine";
import { sendJson } from "@/lib/merchant/client";
import type { AiJob } from "@/types/ai";
import type { VideoSharing } from "@/types/merchant";

/** Which AI pictures run by themselves today, as the server said. */
export type ChatMedia = { onModel: boolean; studio: boolean };

const link = buttonVariants({ variant: "outline", className: "h-11 self-start text-[0.9375rem]" });

/** After the products went to review: the video notice with "do not share", and what comes next. */
export function Closing({
  count,
  left = 0,
  documents,
  media,
  productIds,
  sharing,
  onSharing,
}: {
  count: number;
  /** Unfinished pieces that stayed in the chat. */
  left?: number;
  documents: boolean;
  media: ChatMedia;
  productIds: number[];
  sharing: VideoSharing | null;
  onSharing: (answer: VideoSharing) => void;
}) {
  const t = useTranslations("Chat.closing");
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const declined = sharing === "DECLINED";

  const notice = useRef<HTMLParagraphElement>(null);
  const declinedElsewhere = useRef(onSharing);
  useEffect(() => {
    declinedElsewhere.current = onSharing;
  });
  // Told only once the notice was on the screen. If this fails, the admin sees "not told" and shares nothing.
  useEffect(() => {
    const el = notice.current;
    if (sharing !== null || !el || typeof IntersectionObserver === "undefined") return;
    let sent = false;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (sent || !entry.isIntersecting) return;
        sent = true;
        seen.disconnect();
        // An answer given meanwhile on another device stays, and is shown here.
        void sendJson<{ videoSharing?: VideoSharing | null }>(
          "PUT",
          "/api/merchant/store/video-sharing",
          { answer: "TOLD", onlyIfUnanswered: true },
        ).then((r) => {
          if (r.ok && r.data.videoSharing === "DECLINED") declinedElsewhere.current("DECLINED");
        });
      },
      { threshold: 1 },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [sharing]);

  async function answer(next: VideoSharing) {
    setSaving(true);
    const saved = await sendJson("PUT", "/api/merchant/store/video-sharing", { answer: next });
    setSaving(false);
    setFailed(!saved.ok);
    if (saved.ok) onSharing(next);
  }

  return (
    <div className="flex flex-col gap-3 py-1">
      <p className="font-medium">{t("sent", { count })}</p>
      {documents && (
        <div className="flex flex-col gap-2">
          <p>{t("documents")}</p>
          <Link href="/merchant/documents" className={link}>
            <FileText aria-hidden />
            {t("documentsLink")}
          </Link>
        </div>
      )}
      <MediaNote media={media} productIds={productIds} />
      <div className="flex flex-col gap-2">
        <p ref={notice}>{t(declined ? "declined" : "video")}</p>
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={() => void answer(declined ? "TOLD" : "DECLINED")}
          className="h-11 self-start text-[0.9375rem]"
        >
          {t(declined ? "allow" : "decline")}
        </Button>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t("failed")}
          </p>
        )}
      </div>
      {left > 0 && <p>{t("left", { count: left })}</p>}
      <p className="text-muted-foreground">{t("more")}</p>
    </div>
  );
}

const POLL_MS = 15_000;

/** AI pictures of the sent products: how far they are, or honestly that none are made now. */
function MediaNote({ media, productIds }: { media: ChatMedia; productIds: number[] }) {
  const t = useTranslations("Chat.closing");
  const on = media.onModel || media.studio;
  const [jobs, setJobs] = useState<AiJob[]>([]);
  const ids = productIds.join(",");
  useEffect(() => {
    if (!on || !ids) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let asked = 0;
    const ask = async () => {
      const lists = await Promise.all(
        ids.split(",").map((id) =>
          fetch(`/api/merchant/ai/jobs?productId=${id}`, { cache: "no-store" })
            .then((r) => (r.ok ? (r.json() as Promise<AiJob[]>) : []))
            .catch(() => []),
        ),
      );
      if (stopped) return;
      const all = lists.flat();
      setJobs(all);
      // A job is queued a moment after the photo is saved: ask a few times even without one.
      if (all.some((j) => isRunning(j.status)) || ++asked < 3) timer = setTimeout(ask, POLL_MS);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [on, ids]);

  if (!on) return <p>{t("mediaOff")}</p>;
  const count = (test: (j: AiJob) => boolean) => jobs.filter(test).length;
  const running = count((j) => isRunning(j.status));
  const review = count((j) => j.status === "REVIEW_REQUIRED");
  const failed = count((j) => j.status === "FAILED");
  if (running + review + failed === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <p>
        {[
          running > 0 && t("mediaRunning", { count: running }),
          review > 0 && t("mediaReview", { count: review }),
          failed > 0 && t("mediaFailed", { count: failed }),
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
      {review > 0 && (
        <Link href="/merchant" className={link}>
          {t("mediaLink")}
        </Link>
      )}
    </div>
  );
}

export type ReturnedProduct = { id: number; name: string; note: string | null };

/** Where the catalogue stands: waiting, returned with the reason, or ready after an admin approved it. */
export function News({
  news,
  latest,
  storeName,
  shareUrl,
  returned,
  storeNote,
}: {
  news: CatalogNews;
  /** Links and reasons belong to the current state only, not to older messages. */
  latest: boolean;
  storeName: string;
  shareUrl: string | null;
  returned: ReturnedProduct[];
  storeNote: string | null;
}) {
  const t = useTranslations("Chat");
  switch (news.state) {
    case "ready":
      return (
        <div className="flex flex-col gap-3 py-1">
          <p className="flex items-start gap-2 font-medium">
            <PartyPopper aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-text" />
            {t(shareUrl ? "news.ready" : "news.readyNoLink", { count: news.approved })}
          </p>
          {latest && shareUrl && (
            <>
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener"
                className="self-start link-underline font-medium break-all"
              >
                <span className="sr-only">{t("news.open")}: </span>
                {shareUrl.replace(/^https?:\/\//, "")}
              </a>
              <ShareButton
                url={shareUrl}
                title={t("news.shareTitle", { store: storeName })}
                labels={{
                  share: t("share.share"),
                  copy: t("share.copy"),
                  copied: t("share.copied"),
                  copyFailed: t("share.copyFailed"),
                }}
                className="self-start sm:h-11"
              />
            </>
          )}
        </div>
      );
    case "returned":
      return (
        <div className="flex flex-col gap-3 py-1">
          <p className="flex items-start gap-2 font-medium">
            <Undo2 aria-hidden className="mt-0.5 size-5 shrink-0 text-destructive" />
            {t("news.returned", { count: news.returned })}
          </p>
          {latest && (
            <ul className="flex flex-col gap-3">
              {returned.map((r) => (
                <li key={r.id} className="flex flex-col gap-2 border-t pt-3">
                  <span className="font-medium break-words">{r.name}</span>
                  {r.note && <span>{t("news.reason", { reason: r.note })}</span>}
                  <Link href={`/merchant/products/${r.id}/edit`} className={link}>
                    {t("news.fix")}
                    <span className="sr-only">: {r.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    case "rejected":
      return (
        <div className="flex flex-col gap-3 py-1">
          <p className="font-medium">{t("news.rejected")}</p>
          {latest && storeNote && <p>{t("news.reason", { reason: storeNote })}</p>}
          {latest && (
            <Link href="/merchant/profile" className={link}>
              {t("news.profile")}
            </Link>
          )}
        </div>
      );
    case "partly":
      return <p>{t("news.partly", { approved: news.approved, waiting: news.waiting })}</p>;
    case "waiting":
      return <p>{t("news.waiting", { count: news.waiting })}</p>;
  }
}
