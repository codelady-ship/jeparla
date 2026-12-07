"use client";

import { ChevronLeft, ChevronRight, Images, Play, Sparkles } from "lucide-react";
import Image from "next/image";
import { useState, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { StorePost } from "@/types/api";

/** Texts of the grid and the viewer, translated on the server (no message bundle shipped). */
export type StorePostLabels = {
  store: string;
  video: string;
  /** Per post: "Open post: …" or "Open post (n)". */
  open: Record<number, string>;
  /** "{count} photos" per post with more than one. */
  photos: Record<number, string>;
  /** Alt text per photo position (0-based, up to the 10 photos a post can have). */
  photoAlt: string[];
  videoLabel: string;
  prev: string;
  next: string;
  ai: string;
  close: string;
};

const svg = (url: string) => url.endsWith(".svg");

/**
 * The posts of a store as an Instagram-style grid (#349): three columns of 3:4 tiles, a play
 * mark on a video and a stack mark on a multi-photo post. A tile opens the viewer: the video
 * with its poster and controls (loaded only on open), or the photos as a carousel with
 * buttons and the arrow keys.
 */
export function StorePostGrid({ posts, labels }: { posts: StorePost[]; labels: StorePostLabels }) {
  const [open, setOpen] = useState<StorePost | null>(null);
  const [shot, setShot] = useState(0);
  const total = open?.media.length ?? 0;
  const turn = (to: number) => setShot(Math.min(Math.max(to, 0), Math.max(total - 1, 0)));

  function onKeyDown(e: KeyboardEvent) {
    if (!open || open.mediaType !== "PHOTO") return;
    if (e.key === "ArrowRight") turn(shot + 1);
    if (e.key === "ArrowLeft") turn(shot - 1);
  }

  const current = open?.media[shot];

  return (
    <>
      <ul className="grid grid-cols-3 gap-1 sm:gap-2">
        {posts.map((post) => {
          const cover = post.media[0];
          const still = post.mediaType === "VIDEO" ? cover?.posterUrl : cover?.url;
          return (
            <li key={post.id}>
              <button
                type="button"
                onClick={() => {
                  setShot(0);
                  setOpen(post);
                }}
                aria-label={labels.open[post.id]}
                className="group relative block aspect-[3/4] w-full overflow-hidden rounded-sm bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:rounded-md"
              >
                {still ? (
                  <Image
                    src={still}
                    alt=""
                    fill
                    unoptimized={svg(still)}
                    sizes="(min-width: 1280px) 400px, 33vw"
                    className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
                  />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <Play aria-hidden className="size-8 text-muted-foreground" />
                  </span>
                )}
                <span className="absolute top-1.5 right-1.5 flex items-center gap-1 rounded-sm bg-background/85 px-1.5 py-0.5 text-xs text-foreground">
                  {post.mediaType === "VIDEO" ? (
                    <Play aria-hidden className="size-3.5" />
                  ) : post.media.length > 1 ? (
                    <Images aria-hidden className="size-3.5" />
                  ) : null}
                  {post.mediaType === "VIDEO" && <span className="sr-only">{labels.video}</span>}
                  {post.mediaType === "PHOTO" && post.media.length > 1 && (
                    <span className="sr-only">{labels.photos[post.id]}</span>
                  )}
                </span>
                {post.aiGenerated && (
                  <span className="absolute bottom-1.5 left-1.5">
                    <Badge variant="secondary">
                      <Sparkles aria-hidden />
                      {labels.ai}
                    </Badge>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        {open && current && (
          <DialogContent
            closeLabel={labels.close}
            onKeyDown={onKeyDown}
            className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto p-3 sm:max-w-md"
          >
            <DialogTitle className="sr-only">{labels.store}</DialogTitle>
            <div className="relative mt-8 aspect-[9/16] max-h-[70dvh] w-full overflow-hidden rounded-md bg-muted">
              {open.mediaType === "VIDEO" ? (
                <video
                  key={current.url}
                  src={current.url}
                  poster={current.posterUrl ?? undefined}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={labels.videoLabel}
                  className="size-full object-contain"
                />
              ) : (
                <div aria-roledescription="carousel" className="size-full">
                  <Image
                    key={current.url}
                    src={current.url}
                    alt={labels.photoAlt[shot] ?? labels.store}
                    fill
                    unoptimized={svg(current.url)}
                    sizes="(min-width: 640px) 448px, 100vw"
                    className="object-contain"
                  />
                  {total > 1 && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        aria-label={labels.prev}
                        disabled={shot === 0}
                        onClick={() => turn(shot - 1)}
                        className="absolute top-1/2 left-2 -translate-y-1/2"
                      >
                        <ChevronLeft aria-hidden className="size-5" />
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        aria-label={labels.next}
                        disabled={shot === total - 1}
                        onClick={() => turn(shot + 1)}
                        className="absolute top-1/2 right-2 -translate-y-1/2"
                      >
                        <ChevronRight aria-hidden className="size-5" />
                      </Button>
                      <p
                        aria-live="polite"
                        className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-sm bg-background/85 px-2 py-0.5 text-xs tabular-nums"
                      >
                        {`${shot + 1} / ${total}`}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
            {open.aiGenerated && (
              <Badge variant="secondary" className="self-start">
                <Sparkles aria-hidden />
                {labels.ai}
              </Badge>
            )}
            {open.caption ? (
              <DialogDescription className="text-sm whitespace-pre-line text-foreground">
                {open.caption}
              </DialogDescription>
            ) : null}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
