"use client";

import { Check, ExternalLink, Loader2, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useRouter } from "@/i18n/navigation";
import { taxIdCheckSchema, type TaxIdCheck } from "@/lib/admin/tax-id-check";
import { notices } from "@/lib/notice";
import { TAX_REGISTER_URL } from "@/lib/seller/tax-id";
import type { AdminStore } from "@/types/admin";
import { useAdminForm } from "./admin-dialog";

/**
 * The red blinking mark of a VOEN the seller changed (#478). Hover, focus or a tap opens what to do: compare
 * the numbers, look the new one up and confirm it. The blinking stops while it is pointed at.
 */
export function TaxIdCheckMark({
  store,
  onDone,
}: {
  store: AdminStore;
  onDone: (check: TaxIdCheck) => void;
}) {
  const t = useTranslations("Admin.stores.taxIdCheck");
  const te = useTranslations("Admin.errors");
  const form = useAdminForm();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const error = form.errors.form ?? form.errors.taxId;

  async function confirm() {
    const done = await form.submit<TaxIdCheck, typeof taxIdCheckSchema>(
      "POST",
      `/api/admin/stores/${store.id}/tax-id-check`,
      taxIdCheckSchema,
      { taxId: store.taxId },
    );
    if (!done) return;
    setOpen(false);
    notices.show(t("done", { store: store.name }));
    onDone(done);
    // The count on the tab comes from the server.
    router.refresh();
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        openOnHover
        delay={100}
        closeDelay={200}
        aria-label={t("markOf", { store: store.name })}
        className="blink-alert inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-full bg-destructive px-2.5 text-xs font-semibold whitespace-nowrap text-on-destructive outline-none focus-visible:ring-3 focus-visible:ring-ring pointer-coarse:min-h-11"
      >
        <TriangleAlert aria-hidden className="size-3.5" />
        {t("mark")}
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={t("title")}>
        <p className="font-semibold text-destructive">{t("title")}</p>
        <p>{t("text")}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
          <dt className="text-muted-foreground">{t("before")}</dt>
          <dd>{store.taxIdBefore ?? t("none")}</dd>
          <dt className="text-muted-foreground">{t("now")}</dt>
          <dd className="font-semibold">{store.taxId}</dd>
        </dl>
        <a
          href={TAX_REGISTER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-6 items-center gap-1 self-start link-underline font-medium"
        >
          <ExternalLink aria-hidden className="size-3.5" />
          {t("register")}
        </a>
        {error && (
          <p role="alert" className="text-destructive">
            {te.has(error as "conflict") ? te(error as "conflict") : error}
          </p>
        )}
        <Button
          type="button"
          className="pointer-coarse:h-11"
          disabled={form.busy}
          onClick={confirm}
        >
          {form.busy ? <Loader2 aria-hidden className="animate-spin" /> : <Check aria-hidden />}
          {t("confirm")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
