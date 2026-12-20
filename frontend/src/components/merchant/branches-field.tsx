"use client";

import { MessageCircle, Phone, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { SelectField, TextField } from "@/components/sell/fields";
import { Button } from "@/components/ui/button";
import { MAX_BRANCHES } from "@/lib/merchant/schemas";
import { CITIES } from "@/lib/seller/cities";
import { normalizePhone } from "@/lib/seller/schemas";
import { whatsappLink } from "@/lib/whatsapp";
import type { StoreBranchForm } from "@/types/merchant";

const EMPTY: StoreBranchForm = {
  name: "",
  city: "",
  address: "",
  contactName: "",
  phone: "",
  hasWhatsapp: true,
};

/** The manager at the main address and the store's other addresses (#474). */
export function BranchesField({
  contactName,
  branches,
  onChange,
  error,
}: {
  contactName: string;
  branches: StoreBranchForm[];
  onChange: (patch: { contactName?: string; branches?: StoreBranchForm[] }) => void;
  /** The shown error of a field path such as "branches.0.phone". */
  error: (path: string) => string | undefined;
}) {
  const t = useTranslations("Merchant.profile.branches");
  const tp = useTranslations("Merchant.profile");
  const ts = useTranslations("Sell");
  const add = useRef<HTMLButtonElement>(null);
  const set = (i: number, patch: Partial<StoreBranchForm>) =>
    onChange({ branches: branches.map((b, j) => (j === i ? { ...b, ...patch } : b)) });

  return (
    <fieldset className="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 sm:p-6">
      <legend className="float-left mb-1 w-full font-heading text-xl">{t("title")}</legend>
      <p className="clear-both text-sm text-muted-foreground">{t("intro")}</p>
      <p className="rounded-md border p-3 text-sm">{t("public")}</p>
      <TextField
        id="pr-contact-name"
        label={t("mainContact")}
        optional={ts("optional")}
        autoComplete="off"
        maxLength={80}
        value={contactName}
        onChange={(e) => onChange({ contactName: e.target.value })}
        error={error("contactName")}
        hint={t("mainContactHint")}
      />
      {branches.map((b, i) => {
        const id = `pr-branch-${i}`;
        const phone = normalizePhone(b.phone);
        return (
          <div
            key={i}
            role="group"
            aria-labelledby={`${id}-title`}
            className="flex flex-col gap-4 rounded-lg border p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 id={`${id}-title`} className="text-base font-medium">
                {t("branch", { n: i + 1 })}
              </h3>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="pointer-coarse:h-11"
                aria-label={t("removeOf", { n: i + 1 })}
                onClick={() => {
                  onChange({ branches: branches.filter((_, j) => j !== i) });
                  add.current?.focus();
                }}
              >
                <Trash2 aria-hidden />
                {t("remove")}
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                id={`${id}-city`}
                label={tp("fields.city")}
                placeholder={ts("choose")}
                options={CITIES.map((c) => ({ value: c, label: c }))}
                value={b.city}
                onChange={(e) => set(i, { city: e.target.value })}
                error={error(`branches.${i}.city`)}
              />
              <TextField
                id={`${id}-address`}
                label={tp("fields.address")}
                autoComplete="off"
                maxLength={200}
                placeholder={ts("examples.address")}
                value={b.address}
                onChange={(e) => set(i, { address: e.target.value })}
                error={error(`branches.${i}.address`)}
              />
              <TextField
                id={`${id}-name`}
                label={t("name")}
                optional={ts("optional")}
                autoComplete="off"
                maxLength={80}
                value={b.name}
                onChange={(e) => set(i, { name: e.target.value })}
                error={error(`branches.${i}.name`)}
              />
              <TextField
                id={`${id}-contact`}
                label={t("contact")}
                optional={ts("optional")}
                autoComplete="off"
                maxLength={80}
                value={b.contactName}
                onChange={(e) => set(i, { contactName: e.target.value })}
                error={error(`branches.${i}.contactName`)}
              />
              <TextField
                id={`${id}-phone`}
                label={t("phone")}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="050 123 45 67"
                value={b.phone}
                onChange={(e) => set(i, { phone: e.target.value })}
                error={error(`branches.${i}.phone`)}
              />
              <div className="flex flex-col justify-end gap-2">
                <label htmlFor={`${id}-wa`} className="flex items-center gap-3 text-sm">
                  <input
                    id={`${id}-wa`}
                    type="checkbox"
                    checked={b.hasWhatsapp}
                    onChange={(e) => set(i, { hasWhatsapp: e.target.checked })}
                    className="size-5 shrink-0 accent-primary"
                  />
                  {t("hasWhatsapp")}
                </label>
                {phone && (
                  <a
                    href={b.hasWhatsapp ? whatsappLink(phone, t("testMessage")) : `tel:${phone}`}
                    target={b.hasWhatsapp ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="touch-target relative flex items-center gap-1 self-start link-underline text-sm font-medium"
                  >
                    {b.hasWhatsapp ? (
                      <MessageCircle aria-hidden className="size-4" />
                    ) : (
                      <Phone aria-hidden className="size-4" />
                    )}
                    {t("test", { phone })}
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <Button
        ref={add}
        type="button"
        variant="outline"
        size="lg"
        className="self-start pointer-coarse:h-11"
        disabled={branches.length >= MAX_BRANCHES}
        onClick={() => onChange({ branches: [...branches, EMPTY] })}
      >
        <Plus aria-hidden />
        {t("add")}
      </Button>
    </fieldset>
  );
}
