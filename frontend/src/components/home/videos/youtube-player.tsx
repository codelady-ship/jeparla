"use client";

import { useEffect, useRef, useState } from "react";

const ORIGIN = "https://www.youtube-nocookie.com";
const ENDED = 0;

const post = (frame: HTMLIFrameElement | null, message: object) =>
  frame?.contentWindow?.postMessage(JSON.stringify(message), ORIGIN);
const command = (frame: HTMLIFrameElement | null, func: string, ...args: unknown[]) =>
  post(frame, { event: "command", func, args });

/**
 * YouTube's own player in its privacy mode, driven by its message protocol, so no YouTube script
 * runs on our page. Mounted only once the visitor wants to watch: until then YouTube gets nothing.
 */
export function YouTubePlayer({
  id,
  title,
  playing,
  muted,
  rate,
  onEnded,
}: {
  id: string;
  title: string;
  playing: boolean;
  muted: boolean;
  rate: number;
  onEnded: () => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  // The address is fixed at the start: changing it would restart the video.
  const [src] = useState(
    () =>
      `${ORIGIN}/embed/${id}?${new URLSearchParams({
        autoplay: "1",
        mute: muted ? "1" : "0",
        playsinline: "1",
        rel: "0",
        enablejsapi: "1",
        origin: window.location.origin,
      })}`,
  );
  const latest = useRef({ playing, muted, rate, onEnded });

  useEffect(() => {
    latest.current = { playing, muted, rate, onEnded };
  });

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== ORIGIN || e.source !== ref.current?.contentWindow) return;
      let data: { event?: string; info?: { playerState?: number } | number | null };
      try {
        data = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (data.event === "onReady") {
        ready.current = true;
        const now = latest.current;
        command(ref.current, "setPlaybackRate", now.rate);
        command(ref.current, now.muted ? "mute" : "unMute");
        if (!now.playing) command(ref.current, "pauseVideo");
      }
      const state =
        data.event === "infoDelivery" && typeof data.info === "object"
          ? data.info?.playerState
          : undefined;
      if (state === ENDED) latest.current.onEnded();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (ready.current) command(ref.current, playing ? "playVideo" : "pauseVideo");
  }, [playing]);
  useEffect(() => {
    if (ready.current) command(ref.current, muted ? "mute" : "unMute");
  }, [muted]);
  useEffect(() => {
    if (ready.current) command(ref.current, "setPlaybackRate", rate);
  }, [rate]);

  return (
    <iframe
      ref={ref}
      src={src}
      title={title}
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      // Asks the player to report its state (ready, ended).
      onLoad={() => post(ref.current, { event: "listening", id })}
      className="absolute inset-0 size-full"
    />
  );
}
