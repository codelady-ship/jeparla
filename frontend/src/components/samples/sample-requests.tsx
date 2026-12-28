"use client";

import { Check, Store, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { isMessage } from "@/lib/api/problem";
import { sendJson } from "@/lib/merchant/client";
import { sampleRequestSchema } from "@/lib/samples/request";
import type { SampleRequestKind } from "@/types/sample";

/** "This is my store" and "remove this page" (#646): a phone number for the answer, sent to the admins. */
export function SampleRequests({ slug }: { slug: string }) {
  const t = useTranslations("Samples.request");
  const [kind, setKind] = useState<SampleRequestKind | null>(null);
  const [sent, setSent] = useState<SampleRequestKind | null>(null);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();

  const open = (next: SampleRequestKind) => {
    setError("");
    setKind(next);
  };

  async function send() {
    const parsed = sampleRequestSchema.safeParse({ kind, phone, note });
    if (!parsed.success) return setError("phoneInvalid");
    setBusy(true);
    setError("");
    const result = await sendJson(
      "POST",
      `/api/samples/${encodeURIComponent(slug)}/requests`,
      parsed.data,
    );
    setBusy(false);
    if (!result.ok) return setError(result.errors.phone ?? result.errors.form ?? "server");
    setSent(kind);
    setKind(null);
    setNote("");
  }

  const errorText = isMessage(error)
    ? error
    : t(`errors.${error === "phoneInvalid" || error === "network" ? error : "server"}`);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="h-11 px-4" onClick={() => open("OWNER")}>
          <Store aria-hidden />
          {t("OWNER.button")}
        </Button>
        <Button type="button" variant="ghost" className="h-11 px-4" onClick={() => open("REMOVE")}>
          <Trash2 aria-hidden />
          {t("REMOVE.button")}
        </Button>
      </div>
      <p role="status" className="text-sm">
        {sent && (
          <span className="flex items-start gap-2">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
            {t(`${sent}.sent`)}
          </span>
        )}
      </p>
      <Dialog open={kind !== null} onOpenChange={(o) => !o && !busy && setKind(null)}>
        {kind && (
          <DialogContent
            closeLabel={t("cancel")}
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain"
          >
            <DialogHeader>
              <DialogTitle>{t(`${kind}.button`)}</DialogTitle>
              <DialogDescription>{t(`${kind}.text`)}</DialogDescription>
            </DialogHeader>
            <form
              noValidate
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <div className="flex flex-col gap-1">
                <label htmlFor={`${id}p`} className="text-sm font-medium">
                  {t("phone")}
                </label>
                <Input
                  id={`${id}p`}
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-invalid={error === "phoneInvalid" || undefined}
                  aria-describedby={error ? `${id}e` : undefined}
                  className="h-11 text-base"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${id}n`} className="text-sm font-medium">
                  {t("note")}
                </label>
                <textarea
                  id={`${id}n`}
                  rows={3}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="rounded-md border border-input bg-background p-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>
              {error && (
                <p id={`${id}e`} role="alert" className="text-sm text-destructive">
                  {errorText}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setKind(null)}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={busy} aria-busy={busy || undefined}>
                  {t("send")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
