"use client";

import { Play, Sparkles, Video } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { useChunk } from "@/lib/use-chunk";
import { cn } from "@/lib/utils";

/** The clip of a product as the gallery shows it; `length` is already text ("0:08"). */
export type GalleryVideo = {
  url: string;
  contentType: string;
  aiGenerated: boolean;
  length: string;
  /** Made by us from the photos of the product, not filmed (#516): says so. */
  fromPhotos?: boolean;
};

export type VideoLabels = {
  badge: string;
  ai: string;
  play: string;
  label: string;
  /** Raw template with {n} and {total}. */
  position: string;
  loading: string;
  fromPhotos: string;
};

const loadPlayer = () => import("./video-player");

/**
 * The video frame of the product gallery (#117): the cover photo as the poster and a play
 * button. Nothing of the video is requested until the buyer presses it; then the player chunk
 * and the file load and the clip plays muted. Nothing ever starts by itself, so reduced motion
 * and Save-Data need no special case here. An AI-made clip carries the AI label.
 */
export function VideoSlide({
  video,
  poster,
  showPoster = true,
  sizes,
  labels,
  active = true,
  onCard = false,
}: {
  video: GalleryVideo;
  /** The cover photo; null for a product without photos. */
  poster: { url: string } | null;
  /** False while a hidden carousel slide should not fetch its poster yet (#160). */
  showPoster?: boolean;
  sizes: string;
  labels: VideoLabels;
  active?: boolean;
  /** On a card with badges of its own at the top: these stand below the play button, then under the card's. */
  onCard?: boolean;
}) {
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const { chunk, request } = useChunk(loadPlayer);

  async function start() {
    setStarted(true);
    // The player's file did not come: the button is there for another try (#555).
    if (!(await request())) setStarted(false);
  }

  return (
    <div className="absolute inset-0 bg-muted">
      {poster && showPoster && (
        <Image
          src={poster.url}
          alt=""
          fill
          sizes={sizes}
          unoptimized={poster.url.endsWith(".svg")}
          className="object-cover"
        />
      )}
      {started ? (
        <>
          {chunk && (
            <chunk.VideoPlayer
              url={video.url}
              contentType={video.contentType}
              label={labels.label}
              active={active}
              onPlaying={() => setPlaying(true)}
            />
          )}
          <p className="sr-only" role="status" hidden={playing}>
            {labels.loading}
          </p>
        </>
      ) : (
        <button
          type="button"
          onClick={() => void start()}
          aria-label={labels.play}
          tabIndex={active ? undefined : -1}
          className="group/play absolute inset-0 grid cursor-pointer place-items-center outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          <span className="grid size-16 place-items-center rounded-full bg-background/90 text-foreground shadow-md transition-transform duration-(--duration-base) ease-(--ease-luxe) group-hover/play:scale-105 group-active/play:scale-95 motion-reduce:transition-none">
            <Play aria-hidden className="size-7 translate-x-0.5 fill-current" />
          </span>
        </button>
      )}
      {/* Outside the button: its name is the aria-label, not this visible text (WCAG 2.5.3). */}
      <div
        className={cn(
          "pointer-events-none absolute z-20 flex flex-col items-start gap-1",
          !onCard ? "top-3 left-3" : started ? "top-14 left-2" : "bottom-2 left-2",
        )}
      >
        <Badge variant="secondary">
          <Video aria-hidden />
          {labels.badge}
          <span className="tabular-nums">{video.length}</span>
        </Badge>
        {video.fromPhotos && <Badge variant="secondary">{labels.fromPhotos}</Badge>}
        {video.aiGenerated && (
          <Badge variant="secondary">
            <Sparkles aria-hidden />
            {labels.ai}
          </Badge>
        )}
      </div>
    </div>
  );
}
