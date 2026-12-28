"use client";

import { Moon, RotateCcw, Sun } from "lucide-react";
import { getImageProps } from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { shade, TONE_MAX } from "@/lib/skin-tone";
import { cn } from "cn";

/** Raw templates with {n}, filled in here. */
export type SkinToneLabels = {
  label: string;
  reset: string;
  original: string;
  lighter: string;
  darker: string;
};

/** Large enough for the full view, small enough for the memory of a phone. */
const MAX_WIDTH = 1200;
const STEP = 5;

async function loaded(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** The address of the file the page shows; waits for a photo that is still on its way. */
function shownFile(photo: HTMLImageElement) {
  if (photo.complete && photo.currentSrc) return Promise.resolve(photo.currentSrc);
  return new Promise<string>((resolve) =>
    photo.addEventListener("load", () => resolve(photo.currentSrc || photo.src), { once: true }),
  );
}

/**
 * One end of the slider: the skin alone, over the photo next to it in the same box. Both files come from our own
 * origin (the image optimizer), which reading their pixels needs; it keeps the alpha channel without loss.
 */
function Shade({
  mask,
  lighter,
  strength,
  className,
}: {
  mask: string;
  lighter: boolean;
  strength: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const photo = canvas?.parentElement?.querySelector("img");
    if (!canvas || !photo) return;
    let gone = false;
    async function paint(target: HTMLCanvasElement, source: HTMLImageElement) {
      const { props } = getImageProps({ src: mask, alt: "", width: 1080, height: 1350 });
      const [picture, skin] = await Promise.all([
        shownFile(source).then(loaded),
        loaded(props.src),
      ]);
      if (gone) return;
      const width = Math.min(MAX_WIDTH, picture.naturalWidth);
      const height = Math.round((width * picture.naturalHeight) / picture.naturalWidth);
      const sheet = document.createElement("canvas");
      sheet.width = width;
      sheet.height = height;
      const work = sheet.getContext("2d", { willReadFrequently: true });
      const context = target.getContext("2d");
      if (!work || !context) return;
      const pixels = (img: HTMLImageElement) => {
        work.clearRect(0, 0, width, height);
        work.drawImage(img, 0, 0, width, height);
        return work.getImageData(0, 0, width, height).data;
      };
      const out = shade(pixels(picture), pixels(skin), lighter);
      if (!out) return;
      target.width = width;
      target.height = height;
      context.putImageData(new ImageData(out, width, height), 0, 0);
      target.dataset.painted = "true";
    }
    // A file that does not arrive leaves the photo as it is.
    paint(canvas, photo).catch(() => {});
    return () => {
      gone = true;
    };
  }, [mask, lighter]);
  return (
    <canvas
      ref={ref}
      aria-hidden
      data-skin={lighter ? "lighter" : "darker"}
      className={cn("pointer-events-none absolute inset-0 size-full", className)}
      style={{ opacity: strength }}
    />
  );
}

/** Over a photo (a sibling of its `img`): the chosen tone. Each end is painted the first time it is needed. */
export function SkinToneLayer({
  mask,
  tone,
  className,
}: {
  mask: string;
  tone: number;
  /** The same fit as the photo. */
  className?: string;
}) {
  const [used, setUsed] = useState({ lighter: false, darker: false });
  if (tone > 0 && !used.lighter) setUsed({ ...used, lighter: true });
  if (tone < 0 && !used.darker) setUsed({ ...used, darker: true });
  return (
    <>
      {used.lighter && (
        <Shade mask={mask} lighter strength={Math.max(0, tone) / TONE_MAX} className={className} />
      )}
      {used.darker && (
        <Shade
          mask={mask}
          lighter={false}
          strength={Math.max(0, -tone) / TONE_MAX}
          className={className}
        />
      )}
    </>
  );
}

/** The slider at the right side of a model photo: up is lighter, down is darker, the middle is the photo itself. */
export function SkinToneSlider({
  tone,
  onChange,
  labels,
  className,
}: {
  tone: number;
  onChange: (tone: number) => void;
  labels: SkinToneLabels;
  className?: string;
}) {
  const say = (value: number) =>
    value === 0
      ? labels.original
      : (value > 0 ? labels.lighter : labels.darker).replace("{n}", String(Math.abs(value)));
  return (
    <div
      data-skin-tone
      // A drag here is not a swipe of the carousel, and the arrow keys do not turn the photos of the full view.
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key !== "Escape") e.stopPropagation();
      }}
      className={cn("flex w-11 flex-col items-center justify-center gap-2", className)}
    >
      <div className="flex max-h-60 min-h-0 w-11 flex-1 flex-col items-center gap-1 rounded-full bg-background/90 py-2.5 shadow-sm">
        <Sun aria-hidden className="size-4 shrink-0" />
        <div className="relative min-h-0 flex-1">
          {/* The middle: the photo itself. */}
          <span
            aria-hidden
            className="absolute top-1/2 left-1/2 h-0.5 w-4 -translate-1/2 rounded-full bg-foreground/60"
          />
          <Slider
            orientation="vertical"
            min={-TONE_MAX}
            max={TONE_MAX}
            step={STEP}
            largeStep={25}
            value={tone}
            onValueChange={onChange}
            label={labels.label}
            valueText={say}
          />
        </div>
        <Moon aria-hidden className="size-4 shrink-0" />
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={labels.reset}
        aria-disabled={tone === 0}
        onClick={() => onChange(0)}
        className="size-11 shrink-0 rounded-full bg-background/90 shadow-sm aria-disabled:opacity-60"
      >
        <RotateCcw aria-hidden />
      </Button>
    </div>
  );
}
