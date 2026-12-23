"use client";

import { Flag } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { preload, useChunk } from "@/lib/use-chunk";
import type { ReportLabels } from "./report-dialog";

const load = () => import("./report-dialog");

/**
 * The complaint button. The form is its own chunk, loaded when the button is pointed at, focused
 * or pressed, so the product page does not ship it with the first load (script budget).
 */
export function ReportButton({ productId, labels }: { productId: number; labels: ReportLabels }) {
  const [armed, setArmed] = useState(false);
  const { chunk, request } = useChunk(load);
  const open = async () => {
    setArmed(true);
    if (!(await request())) setArmed(false);
  };
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="self-start text-muted-foreground pointer-coarse:h-11"
      aria-haspopup="dialog"
      onPointerEnter={() => preload(load)}
      onPointerDown={() => preload(load)}
      onFocus={() => preload(load)}
      onClick={open}
    >
      <Flag aria-hidden />
      {labels.open}
    </Button>
  );
  if (!armed || !chunk) return button;
  const Dialog = chunk.ReportDialog;
  return <Dialog productId={productId} labels={labels} defaultOpen />;
}
