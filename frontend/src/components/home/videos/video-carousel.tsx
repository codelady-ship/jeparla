"use client";

import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { formatDecimal } from "@/lib/money";
import type { ChannelVideo } from "@/lib/youtube/parse";

const YouTubePlayer = dynamic(() => import("./youtube-player").then((m) => m.YouTubePlayer), {
  ssr: false,
});

const SPEEDS = [1, 1.5, 2] as const;
/** Time a poster stays before the next one comes, and how long the mouse rests before it plays. */
const NEXT_MS = 6_000;
const HOVER_MS = 300;

const ROUND =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full border bg-card text-foreground transition-colors duration-200 outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** YouTube posters are 480px wide at most, and one address keeps the preloaded one in the cache. */
const POSTER_SIZES = "480px";
const poster = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/**
 * One video per dot (#563). By itself it moves to the next poster; resting the mouse on it plays
 * the video (muted: browsers allow nothing else without a click), a tap or click plays it with
 * sound. While someone watches it never moves on before the video ends. `watching`: "hover" stops
 * when the mouse leaves, "pinned" (a click, also one inside the player) goes on.
 */
export function VideoCarousel({ videos }: { videos: ChannelVideo[] }) {
  const t = useTranslations("HomeVideos");
  const locale = useLocale();
  const [index, setIndex] = useState(0);
  const [watching, setWatching] = useState<"hover" | "pinned" | null>(null);
  const [mounted, setMounted] = useState(false);
  const [muted, setMuted] = useState(true);
  const [rate, setRate] = useState<number>(1);
  const [auto, setAuto] = useState(true);
  const [held, setHeld] = useState(false);
  const [inView, setInView] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The feed can shrink between two visits of the same page.
  const at = Math.min(index, videos.length - 1);
  const video = videos[at];
  const many = videos.length > 1;
  const anyShort = videos.some((v) => v.short);

  /** `keep`: go on watching in the next video; otherwise its poster is shown. */
  function show(n: number, keep = false) {
    setIndex((n + videos.length) % videos.length);
    if (!keep) {
      setWatching(null);
      setMounted(false);
    }
  }

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const moving = many && auto && inView && !held && !watching;
  useEffect(() => {
    if (!moving || reducedMotion()) return;
    const timer = setTimeout(() => {
      if (document.hidden) return;
      setIndex((at + 1) % videos.length);
      setMounted(false);
    }, NEXT_MS);
    return () => clearTimeout(timer);
  }, [moving, at, videos.length]);

  // A click inside the player is not an event here; the page only sees its focus move there.
  useEffect(() => {
    function onBlur() {
      const active = document.activeElement;
      if (active?.tagName === "IFRAME" && root.current?.contains(active)) setWatching("pinned");
    }
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      clearTimeout(hover.current);
    };
  }, []);

  function onEnter(e: React.PointerEvent) {
    if (e.pointerType !== "mouse") return;
    setHeld(true);
    if (reducedMotion()) return;
    hover.current = setTimeout(() => {
      setMounted(true);
      setWatching((w) => w ?? "hover");
    }, HOVER_MS);
  }
  function onLeave(e: React.PointerEvent) {
    if (e.pointerType !== "mouse") return;
    clearTimeout(hover.current);
    setHeld(false);
    setWatching((w) => (w === "hover" ? null : w));
  }
  function play() {
    clearTimeout(hover.current);
    setMuted(false);
    setMounted(true);
    setWatching("pinned");
    // The pressed button goes away: a keyboard stays at the player (#570).
    frame.current?.focus({ preventScroll: true });
  }

  return (
    <div
      ref={root}
      role="group"
      aria-roledescription={t("carousel")}
      aria-label={t("title")}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false);
      }}
      className="flex w-full flex-col items-center gap-5"
    >
      <div className="flex w-full justify-center">
        <div
          onPointerEnter={onEnter}
          onPointerLeave={onLeave}
          className="flex w-full max-w-3xl min-w-0 flex-col items-center gap-4"
        >
          {/* One height for all videos, so the page does not jump when a wide one comes. */}
          <div
            ref={frame}
            tabIndex={-1}
            className={cn(
              "flex w-full items-center justify-center outline-none",
              anyShort && "h-[calc(min(100vw-2*var(--gutter-page),20rem)*16/9)]",
            )}
          >
            <div
              key={video.id}
              data-video={video.id}
              className={cn(
                "relative overflow-hidden rounded-xl bg-scene-deep motion-safe:animate-in motion-safe:duration-500 motion-safe:fade-in",
                video.short ? "aspect-[9/16] w-full max-w-80" : "aspect-video w-full",
              )}
            >
              {/* The next poster is loaded in advance, so a change never shows an empty frame. */}
              {inView && many && (
                <Image
                  src={poster(videos[(at + 1) % videos.length].id)}
                  alt=""
                  fill
                  sizes={POSTER_SIZES}
                  loading="eager"
                  className="invisible"
                />
              )}
              <Image
                src={poster(video.id)}
                alt=""
                fill
                sizes={POSTER_SIZES}
                className="object-cover"
              />
              {mounted && (
                <YouTubePlayer
                  id={video.id}
                  title={video.title}
                  playing={watching !== null}
                  muted={muted}
                  rate={rate}
                  onEnded={() => show(at + 1, many)}
                />
              )}
              {/* Over a player that only the resting mouse started too: a click there turns the sound on. */}
              {!(mounted && watching === "pinned") && (
                <button
                  type="button"
                  onClick={play}
                  aria-label={t("play", { title: video.title })}
                  className="group absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span
                    className={cn(
                      "flex size-16 items-center justify-center rounded-full bg-scene-deep/75 text-scene-ivory transition-transform duration-200 group-hover:scale-105",
                      mounted && watching && "invisible",
                    )}
                  >
                    <Play aria-hidden className="ml-1 size-7 fill-current" />
                  </span>
                </button>
              )}
            </div>
          </div>
          <p
            className="line-clamp-2 min-h-12 max-w-xl text-center font-medium text-balance"
            aria-live={moving ? "off" : "polite"}
          >
            {video.title}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <div role="group" aria-label={t("speed")} className="flex rounded-full border p-0.5">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={rate === s}
                  onClick={() => setRate(s)}
                  className={cn(
                    "h-11 min-w-12 rounded-full px-3 text-sm tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    rate === s ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  {`${formatDecimal(String(s), locale)}x`}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={t(muted ? "unmute" : "mute")}
              className={ROUND}
            >
              {muted ? (
                <VolumeX aria-hidden className="size-5" />
              ) : (
                <Volume2 aria-hidden className="size-5" />
              )}
            </button>
            {many && (
              <button
                type="button"
                onClick={() => setAuto((a) => !a)}
                aria-label={t(auto ? "stop" : "start")}
                className={cn(ROUND, "motion-reduce:hidden")}
              >
                {auto ? (
                  <Pause aria-hidden className="size-4" />
                ) : (
                  <Play aria-hidden className="size-4" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {many && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => show(at - 1)}
            aria-label={t("previous")}
            className={ROUND}
          >
            <ChevronLeft aria-hidden className="size-5" />
          </button>
          {/* Dots of a finger's size do not fit one row of a phone: there it is a count. */}
          <span aria-hidden className="min-w-16 text-center text-sm tabular-nums sm:hidden">
            {at + 1} / {videos.length}
          </span>
          <ul className="hidden justify-center sm:flex">
            {videos.map((v, i) => (
              <li key={v.id}>
                <button
                  type="button"
                  onClick={() => show(i)}
                  aria-label={t("goTo", { n: i + 1, total: videos.length, title: v.title })}
                  aria-current={i === at ? "true" : undefined}
                  className="group flex h-11 min-w-7 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span
                    className={cn(
                      "h-2.5 rounded-full transition-colors duration-200",
                      i === at
                        ? "w-6 bg-gold-text"
                        : "w-2.5 bg-muted-foreground/60 group-hover:bg-foreground",
                    )}
                  />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => show(at + 1)}
            aria-label={t("next")}
            className={ROUND}
          >
            <ChevronRight aria-hidden className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}
