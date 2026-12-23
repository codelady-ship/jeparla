"use client";

import { Flag } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MAX_REPORT_MESSAGE } from "@/lib/report";

export type ReportLabels = {
  open: string;
  title: string;
  text: string;
  reasonsLegend: string;
  reasons: { value: string; label: string }[];
  details: string;
  submit: string;
  sending: string;
  sent: string;
  rateLimited: string;
  failed: string;
  close: string;
};

/** The complaint form of a product; a report goes to the admin queue (#541). */
export function ReportDialog({
  productId,
  labels,
  defaultOpen = false,
}: {
  productId: number;
  labels: ReportLabels;
  /** Opened at once: the lazy button mounts the dialog only after the first press. */
  defaultOpen?: boolean;
}) {
  return (
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="self-start text-muted-foreground pointer-coarse:h-11"
          />
        }
      >
        <Flag aria-hidden />
        {labels.open}
      </DialogTrigger>
      <DialogContent closeLabel={labels.close}>
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{labels.text}</DialogDescription>
        </DialogHeader>
        <ReportForm productId={productId} labels={labels} />
      </DialogContent>
    </Dialog>
  );
}

type State = "idle" | "sending" | "sent" | "rateLimited" | "failed";

function ReportForm({ productId, labels }: { productId: number; labels: ReportLabels }) {
  const [state, setState] = useState<State>("idle");
  // Set before React renders the disabled button: a double click sends one report.
  const busy = useRef(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const data = new FormData(e.currentTarget);
    setState("sending");
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          reason: data.get("reason"),
          message: data.get("details"),
        }),
      });
      setState(res.ok ? "sent" : res.status === 429 ? "rateLimited" : "failed");
    } catch {
      setState("failed");
    } finally {
      busy.current = false;
    }
  }

  if (state === "sent")
    return (
      <>
        <p role="status" className="text-sm">
          {labels.sent}
        </p>
        <DialogFooter>
          {/* The pressed button is gone: focus goes on to this one. */}
          <DialogClose render={<Button autoFocus />}>{labels.close}</DialogClose>
        </DialogFooter>
      </>
    );

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{labels.reasonsLegend}</legend>
        {labels.reasons.map((r, i) => (
          <label key={r.value} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="reason"
              value={r.value}
              defaultChecked={i === 0}
              className="size-4 accent-primary"
            />
            {r.label}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1 text-sm">
        {labels.details}
        <textarea
          name="details"
          rows={3}
          maxLength={MAX_REPORT_MESSAGE}
          className="rounded-md border border-input bg-background p-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </label>
      {(state === "rateLimited" || state === "failed") && (
        <p role="alert" className="text-sm text-destructive">
          {labels[state]}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={state === "sending"}>
          {state === "sending" ? labels.sending : labels.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
