"use client";

import { ZoomIn } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/**
 * A 4:5 thumbnail that opens the same image large in a dialog (#316): the seller
 * compares the original photo and the AI result closely before approving.
 */
export function AiZoomImage({
  src,
  alt,
  label,
  zoomLabel,
  closeLabel,
  badge,
  sizes = "(min-width: 640px) 25vw, 50vw",
  unoptimized = true,
}: {
  src: string;
  alt: string;
  /** Visible caption under the thumbnail and the dialog title, e.g. "Orijinal". */
  label: string;
  /** Screen reader name of the thumbnail button, e.g. "Böyüt: Orijinal". */
  zoomLabel: string;
  closeLabel: string;
  badge?: ReactNode;
  sizes?: string;
  unoptimized?: boolean;
}) {
  return (
    <Dialog>
      <DialogTrigger
        aria-label={zoomLabel}
        className="group relative block aspect-[4/5] w-full cursor-zoom-in overflow-hidden rounded-md bg-muted focus-visible:ring-2 focus-visible:ring-gold focus-visible:outline-none"
      >
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          className="object-cover"
          unoptimized={unoptimized}
        />
        {badge}
        <span className="absolute right-1 bottom-1 rounded-sm bg-background/80 p-1 text-foreground">
          <ZoomIn aria-hidden className="size-4" />
        </span>
      </DialogTrigger>
      <DialogContent closeLabel={closeLabel} className="sm:max-w-2xl">
        <DialogTitle>{label}</DialogTitle>
        <span className="relative block aspect-[4/5] max-h-[75vh] w-full overflow-hidden rounded-md bg-muted">
          <Image
            src={src}
            alt={alt}
            fill
            sizes="(min-width: 640px) 42rem, 100vw"
            className="object-contain"
            unoptimized={unoptimized}
          />
          {badge}
        </span>
      </DialogContent>
    </Dialog>
  );
}
