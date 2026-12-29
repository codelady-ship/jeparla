"use client";

import { Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { holidaySchema } from "@/lib/admin/settings";
import { dayLabel } from "@/lib/merchant/smart-pricing";
import { notices } from "@/lib/notice";
import type { AdminHoliday } from "@/types/admin";
import type { LocalizedText } from "@/types/api";
import { AdminDialog, Field, fieldClass, useAdminForm } from "./admin-dialog";
import { AddButton, Empty, Section } from "./catalog-settings";

const LANGS = ["az", "en", "ru"] as const;

type Draft = Omit<AdminHoliday, "id"> & { id: number | null };

const NEW: Draft = {
  id: null,
  name: { az: "", en: "", ru: "" },
  day: "",
  yearly: true,
  active: true,
};

/** Holidays stores are reminded of a week before (#360): add, change, hide. */
export function Holidays({ initial }: { initial: AdminHoliday[] }) {
  const t = useTranslations("Admin");
  const locale = useLocale() as keyof LocalizedText;
  const [rows, setRows] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const form = useAdminForm();

  function open(next: Draft) {
    form.setErrors({});
    setDraft(next);
  }

  async function save() {
    if (!draft) return;
    const { id, ...body } = draft;
    const saved = await form.submit<AdminHoliday, typeof holidaySchema>(
      id === null ? "POST" : "PUT",
      id === null ? "/api/admin/holidays" : `/api/admin/holidays/${id}`,
      holidaySchema,
      body,
    );
    if (!saved) return;
    setRows((all) =>
      id === null ? [...all, saved] : all.map((r) => (r.id === saved.id ? saved : r)),
    );
    setDraft(null);
    notices.show(t(id === null ? "catalog.added" : "catalog.saved", { name: saved.name[locale] }));
  }

  const check = (key: "yearly" | "active", label: string) =>
    draft && (
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          checked={draft[key]}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.checked })}
          className="size-5 shrink-0 accent-primary"
        />
        {label}
      </label>
    );

  return (
    <Section
      id="holidays"
      title={t("catalog.holidays")}
      intro={t("catalog.holidaysIntro")}
      action={<AddButton label={t("catalog.addHoliday")} onClick={() => open(NEW)} />}
    >
      {rows.length === 0 ? (
        <Empty text={t("catalog.noHolidays")} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((h) => (
            <li key={h.id} className="flex items-start justify-between gap-3 rounded-lg border p-4">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="flex flex-wrap items-center gap-2 font-medium break-words">
                  {h.name[locale]}
                  {!h.active && <Badge variant="outline">{t("catalog.hidden")}</Badge>}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {h.yearly
                    ? `${dayLabel(h.day).slice(0, 5)} · ${t("catalog.yearly")}`
                    : `${dayLabel(h.day)} · ${t("catalog.once")}`}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="pointer-coarse:h-11"
                aria-label={t("actions.named", { action: t("catalog.edit"), name: h.name[locale] })}
                onClick={() => open(h)}
              >
                <Pencil aria-hidden />
                <span className="sr-only sm:not-sr-only">{t("catalog.edit")}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <AdminDialog
        open={draft !== null}
        onOpenChange={(o) => !o && setDraft(null)}
        title={t(draft?.id === null ? "catalog.addHoliday" : "catalog.editHoliday")}
        description={t("catalog.holidayText")}
        submitLabel={t("catalog.save")}
        busy={form.busy}
        formError={form.errors.form}
        onSubmit={() => void save()}
      >
        {draft && (
          <>
            {LANGS.map((l) => (
              <Field key={l} label={t(`catalog.name.${l}`)} error={form.errors[`name.${l}`]}>
                {(props) => (
                  <input
                    {...props}
                    lang={l}
                    value={draft.name[l]}
                    maxLength={60}
                    onChange={(e) =>
                      setDraft({ ...draft, name: { ...draft.name, [l]: e.target.value } })
                    }
                    className={fieldClass}
                  />
                )}
              </Field>
            ))}
            <Field label={t("catalog.day")} error={form.errors.day}>
              {(props) => (
                <input
                  {...props}
                  type="date"
                  value={draft.day}
                  onChange={(e) => setDraft({ ...draft, day: e.target.value })}
                  className={fieldClass}
                />
              )}
            </Field>
            {check("yearly", t("catalog.yearly"))}
            {check("active", t("catalog.holidayShown"))}
          </>
        )}
      </AdminDialog>
    </Section>
  );
}
