"use client";

import { ArrowLeft, ArrowRight, Images, Loader2, Play, Sparkles, Trash2 } from "lucide-react";
import Image from "next/image";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { sendJson } from "@/lib/merchant/client";
import { move } from "@/lib/merchant/images";
import { postClipLength } from "@/lib/merchant/posts";
import type { StorePost } from "@/types/api";

/** The seller's own posts (#349): newest first, with delete and the photo order. */
export function PostList({
  posts,
  onChange,
}: {
  posts: StorePost[];
  onChange: (posts: StorePost[]) => void;
}) {
  const t = useTranslations("Merchant.posts");
  const format = useFormatter();
  const [confirm, setConfirm] = useState<StorePost | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });

  async function remove(post: StorePost) {
    setBusy(post.id);
    setProblem(null);
    setNotice(null);
    const res = await sendJson("DELETE", `/api/merchant/posts/${post.id}`, {});
    setBusy(null);
    setConfirm(null);
    if (!res.ok) return setProblem(t("errors.deleteFailed"));
    onChange(posts.filter((p) => p.id !== post.id));
    setNotice(t("deleted"));
  }

  async function reorder(post: StorePost, from: number, to: number) {
    const media = move(post.media, from, to);
    setBusy(post.id);
    setProblem(null);
    setNotice(null);
    const res = await sendJson<StorePost>("PUT", `/api/merchant/posts/${post.id}/media/order`, {
      mediaIds: media.map((m) => m.id),
    });
    setBusy(null);
    if (!res.ok) return setProblem(t("errors.orderFailed"));
    onChange(posts.map((p) => (p.id === post.id ? res.data : p)));
    setNotice(t("orderSaved"));
  }

  return (
    <section aria-labelledby="own-posts" className="flex flex-col gap-4">
      <h2 id="own-posts" className="text-2xl">
        {t("listTitle")}
      </h2>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {posts.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => {
            const video = post.mediaType === "VIDEO" ? post.media[0] : null;
            return (
              <li key={post.id} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
                <div className="relative aspect-[3/4] overflow-hidden rounded-md bg-muted">
                  {video ? (
                    <video
                      src={video.url}
                      poster={video.posterUrl ?? undefined}
                      controls
                      muted
                      playsInline
                      preload="metadata"
                      aria-label={t("videoPreview")}
                      className="size-full object-contain"
                    />
                  ) : (
                    post.media[0] && (
                      <Image
                        src={post.media[0].url}
                        alt={t("photoAlt", { n: 1 })}
                        fill
                        unoptimized
                        sizes="(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw"
                        className="object-cover"
                      />
                    )
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="secondary">
                    {video ? <Play aria-hidden /> : <Images aria-hidden />}
                    {video
                      ? t("video", { length: postClipLength(video.durationMs ?? 0) })
                      : t("photos", { count: post.media.length })}
                  </Badge>
                  {post.aiGenerated && (
                    <Badge variant="secondary">
                      <Sparkles aria-hidden />
                      {t("aiBadge")}
                    </Badge>
                  )}
                  <time dateTime={post.createdAt} className="text-muted-foreground">
                    {date(post.createdAt)}
                  </time>
                </div>
                <p className="line-clamp-3 text-sm">
                  {post.caption ?? <span className="text-muted-foreground">{t("noCaption")}</span>}
                </p>
                {!video && post.media.length > 1 && (
                  <ol className="flex flex-wrap gap-2">
                    {post.media.map((m, i) => (
                      <li key={m.id} className="flex flex-col items-center gap-1">
                        <div className="relative size-14 overflow-hidden rounded bg-muted">
                          <Image
                            src={m.url}
                            alt={t("photoAlt", { n: i + 1 })}
                            fill
                            unoptimized
                            sizes="56px"
                            className="object-cover"
                          />
                        </div>
                        <div className="flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={busy !== null || i === 0}
                            aria-label={t("moveUpOf", { n: i + 1 })}
                            onClick={() => void reorder(post, i, i - 1)}
                          >
                            <ArrowLeft aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={busy !== null || i === post.media.length - 1}
                            aria-label={t("moveDownOf", { n: i + 1 })}
                            onClick={() => void reorder(post, i, i + 1)}
                          >
                            <ArrowRight aria-hidden />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="mt-auto self-start"
                  disabled={busy !== null}
                  aria-label={t("deleteOf", { date: date(post.createdAt) })}
                  onClick={() => setConfirm(post)}
                >
                  {busy === post.id ? (
                    <Loader2 aria-hidden className="animate-spin" />
                  ) : (
                    <Trash2 aria-hidden />
                  )}
                  {t("delete")}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent closeLabel={t("close")}>
          <DialogHeader>
            <DialogTitle>{t("deleteTitle")}</DialogTitle>
            <DialogDescription>{t("deleteText")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("cancel")}</DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={busy !== null}
              onClick={() => confirm && void remove(confirm)}
            >
              {busy !== null && <Loader2 aria-hidden className="animate-spin" />}
              {t("deleteConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
