"use client";

import { Pencil, Plus, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { promptSchema } from "@/lib/admin/settings";
import { notices } from "@/lib/notice";
import type { AdminCategory } from "@/types/admin";
import type { LocalizedText } from "@/types/api";
import type { AdminPrompt } from "@/types/contact-prompts";
import { AdminDialog, Field, fieldClass, useAdminForm } from "./admin-dialog";
import { AddButton, Empty, Section } from "./catalog-settings";

const LANGS = ["az", "en", "ru"] as const;
const BLANK: LocalizedText = { az: "", en: "", ru: "" };
const MAX_ANSWERS = 20;

type Draft = Omit<AdminPrompt, "id" | "options"> & {
  id: number | null;
  options: { id: number | null; label: LocalizedText }[];
};

/** Questions a buyer answers before writing to a store (#361), per category. */
export function ContactPrompts({
  initial,
  categories,
}: {
  initial: AdminPrompt[];
  categories: AdminCategory[];
}) {
  const t = useTranslations("Admin");
  const locale = useLocale() as keyof LocalizedText;
  const [rows, setRows] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const form = useAdminForm();
  const categoryName = (id: number | null) =>
    categories.find((c) => c.id === id)?.name[locale] ?? t("catalog.everyProduct");

  function open(next: Draft) {
    form.setErrors({});
    setDraft(next);
  }

  const setOption = (index: number, label: LocalizedText) =>
    setDraft(
      (d) => d && { ...d, options: d.options.map((o, i) => (i === index ? { ...o, label } : o)) },
    );

  async function save() {
    if (!draft) return;
    const { id, ...body } = draft;
    const saved = await form.submit<AdminPrompt, typeof promptSchema>(
      id === null ? "POST" : "PUT",
      id === null ? "/api/admin/contact-prompts" : `/api/admin/contact-prompts/${id}`,
      promptSchema,
      body,
    );
    if (!saved) return;
    setRows((all) =>
      (id === null ? [...all, saved] : all.map((r) => (r.id === saved.id ? saved : r))).sort(
        (a, b) => a.sortOrder - b.sortOrder || a.id - b.id,
      ),
    );
    setDraft(null);
    notices.show(t(id === null ? "catalog.added" : "catalog.saved", { name: saved.title[locale] }));
  }

  const check = (key: "sizeGuide" | "preciousOnly" | "active", label: string) =>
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
      id="contact-prompts"
      title={t("catalog.prompts")}
      intro={t("catalog.promptsIntro")}
      action={
        <AddButton
          label={t("catalog.addPrompt")}
          onClick={() =>
            open({
              id: null,
              categoryId: null,
              title: BLANK,
              reply: BLANK,
              sizeGuide: false,
              preciousOnly: false,
              sortOrder: Math.max(0, ...rows.map((r) => r.sortOrder)) + 10,
              active: true,
              options: [
                { id: null, label: BLANK },
                { id: null, label: BLANK },
              ],
            })
          }
        />
      }
    >
      {rows.length === 0 ? (
        <Empty text={t("catalog.noPrompts")} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-3 rounded-lg border p-4">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="flex flex-wrap items-center gap-2 font-medium break-words">
                  {p.title[locale]}
                  {!p.active && <Badge variant="outline">{t("catalog.hidden")}</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {categoryName(p.categoryId)}
                  {" · "}
                  {t("catalog.answersCount", { count: p.options.length })}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="pointer-coarse:h-11"
                aria-label={t("actions.named", {
                  action: t("catalog.edit"),
                  name: p.title[locale],
                })}
                onClick={() => open(p)}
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
        title={t(draft?.id === null ? "catalog.addPrompt" : "catalog.editPrompt")}
        description={t("catalog.promptText")}
        submitLabel={t("catalog.save")}
        busy={form.busy}
        formError={form.errors.form ?? form.errors.options}
        onSubmit={() => void save()}
      >
        {draft && (
          <>
            <Field label={t("catalog.promptCategory")} error={form.errors.categoryId}>
              {(props) => (
                <select
                  {...props}
                  value={draft.categoryId ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, categoryId: Number(e.target.value) || null })
                  }
                  className={fieldClass}
                >
                  <option value="">{t("catalog.everyProduct")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name[locale]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {LANGS.map((l) => (
              <Field key={l} label={t(`catalog.name.${l}`)} error={form.errors[`title.${l}`]}>
                {(props) => (
                  <input
                    {...props}
                    lang={l}
                    value={draft.title[l]}
                    maxLength={80}
                    onChange={(e) =>
                      setDraft({ ...draft, title: { ...draft.title, [l]: e.target.value } })
                    }
                    className={fieldClass}
                  />
                )}
              </Field>
            ))}
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-semibold">{t("catalog.promptAnswers")}</legend>
              {draft.options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
                    {LANGS.map((l) => (
                      <input
                        key={l}
                        lang={l}
                        aria-label={t("catalog.answer", { n: i + 1, lang: l })}
                        aria-invalid={form.errors[`options.${i}.label.${l}`] ? true : undefined}
                        placeholder={l}
                        value={o.label[l]}
                        maxLength={80}
                        onChange={(e) => setOption(i, { ...o.label, [l]: e.target.value })}
                        className={`${fieldClass} min-w-0`}
                      />
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0 pointer-coarse:size-11"
                    disabled={draft.options.length <= 2}
                    aria-label={t("catalog.removeAnswer", { n: i + 1 })}
                    onClick={() =>
                      setDraft({ ...draft, options: draft.options.filter((_, k) => k !== i) })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              ))}
              {Object.keys(form.errors).some((k) => k.startsWith("options.")) && (
                <p role="alert" className="text-sm text-destructive">
                  {t("errors.required")}
                </p>
              )}
              <Button
                type="button"
                variant="outline"
                className="self-start pointer-coarse:h-11"
                disabled={draft.options.length >= MAX_ANSWERS}
                onClick={() =>
                  setDraft({ ...draft, options: [...draft.options, { id: null, label: BLANK }] })
                }
              >
                <Plus aria-hidden />
                {t("catalog.addAnswer")}
              </Button>
            </fieldset>
            {LANGS.map((l) => (
              <Field
                key={l}
                label={t("catalog.promptReply", { lang: l })}
                error={form.errors[`reply.${l}`]}
              >
                {(props) => (
                  <textarea
                    {...props}
                    lang={l}
                    rows={2}
                    maxLength={1000}
                    value={draft.reply[l]}
                    onChange={(e) =>
                      setDraft({ ...draft, reply: { ...draft.reply, [l]: e.target.value } })
                    }
                    className={`${fieldClass} h-auto py-2`}
                  />
                )}
              </Field>
            ))}
            <Field label={t("catalog.promptOrder")} error={form.errors.sortOrder}>
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min={0}
                  value={draft.sortOrder}
                  onChange={(e) => setDraft({ ...draft, sortOrder: Number(e.target.value) })}
                  className={fieldClass}
                />
              )}
            </Field>
            {check("sizeGuide", t("catalog.promptSizeGuide"))}
            {check("preciousOnly", t("catalog.promptPrecious"))}
            {check("active", t("catalog.promptShown"))}
          </>
        )}
      </AdminDialog>
    </Section>
  );
}
