"use client";

import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shortDate } from "@/lib/admin/filter";
import { notices } from "@/lib/notice";
import {
  addMonths,
  freeEnd,
  PLAN_NOTE_MAX,
  planSchemaFor,
  STORE_PLANS,
  type PlanPeriod,
  type StorePlan,
} from "@/lib/store-plan";
import type { AdminStore } from "@/types/admin";
import { AdminDialog, Field, fieldClass, ReasonField, useAdminForm } from "./admin-dialog";

const EXTEND_MONTHS = [1, 3, 12] as const;

/** Sets the plan of a store and the day it ends (#397); saving also closes the seller's request. */
export function PlanButton({
  store,
  today,
  onChange,
}: {
  store: AdminStore;
  /** Baku calendar day. */
  today: string;
  onChange: (period: PlanPeriod) => void;
}) {
  const t = useTranslations("Admin.plan");
  const ta = useTranslations("Admin");
  const form = useAdminForm();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<StorePlan>(store.plan);
  const [endsOn, setEndsOn] = useState(store.planEndsOn);
  const [note, setNote] = useState("");

  function show() {
    form.setErrors({});
    setPlan(store.plan);
    setEndsOn(store.planEndsOn);
    setNote("");
    setOpen(true);
  }

  /** Back to FREE: the original free month. To PREMIUM: the date stays, unless it is over. */
  function choose(next: StorePlan) {
    setPlan(next);
    if (next === store.plan) setEndsOn(store.planEndsOn);
    else if (next === "FREE") setEndsOn(freeEnd(store.submittedAt));
    else if (endsOn < today) setEndsOn(addMonths(today, 1));
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={ta("actions.named", { action: t("change"), name: store.name })}
        onClick={show}
      >
        <CalendarClock aria-hidden />
        {t("change")}
      </Button>
      <AdminDialog
        open={open}
        onOpenChange={setOpen}
        title={t("dialogTitle", { name: store.name })}
        description={t("dialogText")}
        submitLabel={t("save")}
        busy={form.busy}
        formError={form.errors.form}
        onSubmit={async () => {
          const done = await form.submit<PlanPeriod, ReturnType<typeof planSchemaFor>>(
            "PUT",
            `/api/admin/stores/${store.id}/plan`,
            planSchemaFor(store),
            { plan, planEndsOn: endsOn, note },
          );
          if (!done) return;
          setOpen(false);
          onChange({
            plan: done.plan,
            planEndsOn: done.planEndsOn,
            planRequestedAt: done.planRequestedAt ?? null,
          });
          notices.show(
            t("saved", {
              name: store.name,
              plan: t(`name.${done.plan}`),
              date: shortDate(done.planEndsOn),
            }),
          );
        }}
      >
        {store.planRequestedAt && (
          <p className="rounded-md bg-muted p-3 text-sm">
            {t("requestNote", { date: shortDate(store.planRequestedAt) })}
          </p>
        )}
        <Field label={t("label")} error={form.errors.plan}>
          {(props) => (
            <select
              {...props}
              value={plan}
              onChange={(e) => choose(e.target.value as StorePlan)}
              className={fieldClass}
            >
              {STORE_PLANS.map((p) => (
                <option key={p} value={p}>
                  {t(`name.${p}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="flex flex-col gap-2">
          <Field label={t("endsOn")} error={form.errors.planEndsOn}>
            {(props) => (
              <Input
                {...props}
                type="date"
                required
                value={endsOn}
                onChange={(e) => setEndsOn(e.target.value)}
                className="h-11"
              />
            )}
          </Field>
          <div role="group" aria-label={t("extend")} className="flex flex-wrap gap-2">
            {EXTEND_MONTHS.map((months) => (
              <Button
                key={months}
                type="button"
                variant="outline"
                className="h-11 sm:h-8"
                // An ended or empty date is extended from today.
                onClick={() => setEndsOn(addMonths(endsOn > today ? endsOn : today, months))}
              >
                {t("addMonths", { months })}
              </Button>
            ))}
          </div>
        </div>
        <ReasonField
          label={t("note")}
          hint={t("noteHint")}
          value={note}
          onChange={setNote}
          error={form.errors.note}
          max={PLAN_NOTE_MAX}
        />
      </AdminDialog>
    </>
  );
}
