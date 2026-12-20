"use client";

import { Pause, Play } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "cn";

type Logo = { id: number; slug: string; name: string; logoUrl: string };

/** Fewer logos than this do not fill the row: they stand still. */
const MIN_MOVING = 6;

/**
 * Store logos that move slowly from left to right (#402). The second copy closes the loop and is
 * hidden from keyboards and screen readers. A button stops the movement, hover and focus pause it,
 * a logo reached with the keyboard is scrolled into view,
 * and with reduced motion the row stands still and scrolls by hand (globals.css, .logo-strip).
 */
export function LogoStrip({
  logos,
  labels,
}: {
  logos: Logo[];
  labels: { title: string; pause: string; play: string };
}) {
  const [paused, setPaused] = useState(false);
  const moving = logos.length >= MIN_MOVING;
  const row = (copy: boolean) => (
    <ul
      aria-hidden={copy || undefined}
      className={cn("flex shrink-0 gap-4 pr-4", copy && "logo-strip-copy")}
    >
      {logos.map((s) => (
        <li key={s.id}>
          <Link
            href={`/stores/${s.slug}`}
            prefetch={false}
            tabIndex={copy ? -1 : undefined}
            className="flex h-20 w-36 items-center justify-center rounded-lg border bg-card p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Image
              src={s.logoUrl}
              alt={s.name}
              width={112}
              height={56}
              unoptimized={s.logoUrl.endsWith(".svg")}
              className="max-h-14 w-auto object-contain"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-labelledby="store-logos" className="mb-10">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="store-logos" className="text-2xl">
          {labels.title}
        </h2>
        {moving && (
          <Button
            variant="outline"
            size="icon"
            className="logo-strip-toggle size-11"
            aria-label={paused ? labels.play : labels.pause}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          </Button>
        )}
      </div>
      <div
        className="logo-strip overflow-x-auto"
        data-moving={moving && !paused}
        onFocus={(e) => {
          if (e.target.matches(":focus-visible")) {
            e.target.scrollIntoView({ block: "nearest", inline: "nearest" });
          }
        }}
        onBlur={(e) => {
          // The loop needs the row unscrolled, or its end would show an empty place.
          if (moving && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.scrollLeft = 0;
        }}
      >
        <div className="logo-strip-track flex w-max py-1">
          {row(false)}
          {moving && row(true)}
        </div>
      </div>
    </section>
  );
}
