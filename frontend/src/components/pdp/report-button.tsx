"use client";

import { Flag } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ReportLabels } from "./report-dialog";

const load = () => import("./report-dialog");
const ReportDialog = lazy(() => load().then((m) => ({ default: m.ReportDialog })));

/**
 * The complaint button. The form is its own chunk, loaded when the button is pointed at, focused
 * or pressed, so the product page does not ship it with the first load (script budget).
 */
export function ReportButton({ labels }: { labels: ReportLabels }) {
  const [armed, setArmed] = useState(false);
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="self-start text-muted-foreground pointer-coarse:h-11"
      aria-haspopup="dialog"
      onPointerEnter={() => void load()}
      onPointerDown={() => void load()}
      onFocus={() => void load()}
      onClick={() => setArmed(true)}
    >
      <Flag aria-hidden />
      {labels.open}
    </Button>
  );
  if (!armed) return button;
  return (
    <Suspense fallback={button}>
      <ReportDialog labels={labels} defaultOpen />
    </Suspense>
  );
}
