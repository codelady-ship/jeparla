"use client";

import { Check, Copy, KeyRound, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { shortDate } from "@/lib/admin/filter";
import { AdminDialog, fieldClass, useAdminForm } from "./admin-dialog";

/**
 * A one-time password reset link for an account without a usable email (a phone-only seller,
 * #131, #491). The link is shown once, only in this dialog, and is gone when it closes; the
 * admin passes it to the account's owner through a channel they trust (their own phone number).
 * The password itself is never stored or shown.
 */
export function ResetLinkButton({
  id,
  name,
  phone,
}: {
  id: number;
  name: string;
  phone: string | null;
}) {
  const t = useTranslations("Admin");
  const [confirming, setConfirming] = useState(false);
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const form = useAdminForm();
  const label = t("users.resetLink");

  async function issue() {
    const done = await form.submit<{ url: string; expiresAt: string }, z.ZodUnknown>(
      "POST",
      `/api/admin/users/${id}/reset-link`,
      z.unknown(),
      {},
    );
    if (!done) return;
    setConfirming(false);
    setCopied(false);
    setLink(done);
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        aria-label={t("actions.named", { action: label, name })}
        onClick={() => {
          form.setErrors({});
          setConfirming(true);
        }}
      >
        <KeyRound aria-hidden />
        {label}
      </Button>
      <AdminDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("users.resetTitle", { name })}
        description={t("users.resetText", { phone: phone ?? "" })}
        submitLabel={label}
        busy={form.busy}
        formError={form.errors.form}
        onSubmit={() => void issue()}
      />
      <Dialog open={link !== null} onOpenChange={(o) => !o && setLink(null)}>
        {link && (
          <DialogContent closeLabel={t("confirm.close")}>
            <DialogHeader>
              <DialogTitle>{t("users.linkTitle", { name })}</DialogTitle>
              <DialogDescription>
                {t("users.linkExpires", {
                  date: `${shortDate(link.expiresAt)} ${link.expiresAt.slice(11, 16)}`,
                })}
              </DialogDescription>
            </DialogHeader>
            <p
              role="note"
              className="flex gap-2 rounded-md border border-destructive/40 p-3 text-sm"
            >
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
              {t("users.linkWarning")}
            </p>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t("users.linkLabel")}
              <input
                readOnly
                value={link.url}
                onFocus={(e) => e.currentTarget.select()}
                className={`${fieldClass} font-mono text-xs`}
              />
            </label>
            <p aria-live="polite" className="sr-only">
              {copied ? t("users.copied") : ""}
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLink(null)}>
                {t("confirm.close")}
              </Button>
              <Button type="button" onClick={() => void copy()}>
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? t("users.copied") : t("users.copy")}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
