"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { isMessage } from "@/lib/api/problem";
import { sendJson } from "@/lib/merchant/client";
import { notices } from "@/lib/notice";

/**
 * Deletes one of the seller's own products after a confirmation that names it (#663). With
 * `onDeleted` (the list) the caller drops the row; without it (the edit page) the seller goes
 * back to the list. The backend checks whose product it is.
 */
export function ProductDeleteButton({
  id,
  name,
  onDeleted,
}: {
  id: number;
  name: string;
  onDeleted?: () => void;
}) {
  const t = useTranslations("Merchant.products.delete");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    const res = await sendJson("DELETE", `/api/merchant/products/${id}`, {});
    setBusy(false);
    if (!res.ok) {
      const form = res.errors.form ?? "";
      return setError(isMessage(form) ? form : t("failed"));
    }
    setOpen(false);
    notices.show(t("done", { name }));
    if (onDeleted) onDeleted();
    else router.replace("/merchant/products");
    // Also drops the pages this browser keeps, so the product is not shown from them.
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        variant="destructive"
        size="lg"
        aria-label={t("named", { name })}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Trash2 aria-hidden />
        {t("button")}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        {open && (
          <DialogContent closeLabel={t("cancel")}>
            <DialogHeader>
              <DialogTitle className="pr-8 leading-snug break-words">
                {t("title", { name })}
              </DialogTitle>
              <DialogDescription>{t("text")}</DialogDescription>
            </DialogHeader>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="lg"
                disabled={busy}
                aria-busy={busy}
                onClick={() => void remove()}
              >
                {busy && <Loader2 aria-hidden className="animate-spin" />}
                {t("confirm")}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
