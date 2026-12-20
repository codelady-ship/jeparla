"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/** The full view of a photo. Its own chunk: the gallery loads it when a photo is pointed at or opened. */
export function ZoomDialog({
  open,
  onOpenChange,
  onKeyDown,
  closeLabel,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onKeyDown: (e: KeyboardEvent) => void;
  closeLabel: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={closeLabel}
        className="max-w-[min(92vw,56rem)] p-2 sm:max-w-[min(92vw,56rem)]"
        onKeyDown={onKeyDown}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
