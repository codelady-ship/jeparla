"use client";

import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notices } from "@/lib/notice";

/** Copies one address on every device; the visible address next to it says which. */
export function CopyLink({
  url,
  label,
  ariaLabel,
  copied,
  failed,
}: {
  url: string;
  label: string;
  /** When the same button repeats in a list. */
  ariaLabel?: string;
  copied: string;
  failed: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-label={ariaLabel}
      className="h-11 px-4 sm:h-10"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          notices.show(copied);
        } catch {
          notices.show(failed);
        }
      }}
    >
      <Copy aria-hidden />
      {label}
    </Button>
  );
}
