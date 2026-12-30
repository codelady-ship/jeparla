"use client";

import { Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useSend } from "@/components/promo/use-send";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { amountOf } from "@/lib/crm/month";
import { EXPENSE_KINDS, type CrmExpense, type CrmSale } from "@/types/crm";

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

function Field({ label, hint, children }: { label: string; hint?: string; children: FieldInput }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-describedby": hint ? `${id}-hint` : undefined })}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
type FieldInput = (props: { id: string; "aria-describedby"?: string }) => ReactNode;

/** The dialog of one row: "add" without `row`, else change or delete it. */
function RowDialog({
  path,
  id,
  name,
  title,
  secondary = false,
  body,
  children,
}: {
  path: string;
  id?: number;
  /** Names the row for screen readers. */
  name?: string;
  title: string;
  /** One main button per screen: the other "add" is quieter. */
  secondary?: boolean;
  body: (data: FormData) => unknown;
  children: ReactNode;
}) {
  const t = useTranslations("Crm.form");
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const { busy, error, send } = useSend();
  const url = id === undefined ? path : `${path}/${id}`;

  function change(next: boolean) {
    setOpen(next);
    setSure(false);
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (await send(url, id === undefined ? "POST" : "PUT", body(data))) change(false);
  }
  async function remove() {
    if (!sure) return setSure(true);
    if (await send(url, "DELETE")) change(false);
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      {id === undefined ? (
        <DialogTrigger
          render={<Button variant={secondary ? "outline" : "default"} className="h-11" />}
        >
          <Plus aria-hidden />
          {title}
        </DialogTrigger>
      ) : (
        <DialogTrigger
          render={<Button variant="ghost" size="icon" className="size-11" />}
          aria-label={t("editNamed", { name: name ?? "" })}
        >
          <Pencil aria-hidden />
        </DialogTrigger>
      )}
      <DialogContent
        closeLabel={t("close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{t("private")}</DialogDescription>
        <form onSubmit={save} className="flex flex-col gap-4">
          {children}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy} className="h-11">
              {t("save")}
            </Button>
            {id !== undefined && (
              <Button
                type="button"
                variant={sure ? "destructive" : "outline"}
                disabled={busy}
                onClick={remove}
                className="h-11"
              >
                {t(sure ? "deleteSure" : "delete")}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const amount = {
  type: "text",
  inputMode: "decimal",
  autoComplete: "off",
  maxLength: 16,
  pattern: "[0-9 ]+([.,][0-9]{1,2})?",
  className: "h-11 tabular-nums",
} as const;

/** `day`: what a new row starts with. */
export function SaleDialog({ sale, day }: { sale?: CrmSale; day: string }) {
  const t = useTranslations("Crm.form");
  return (
    <RowDialog
      path="/api/merchant/crm/sales"
      id={sale?.id}
      name={sale?.title}
      title={t(sale ? "editSale" : "addSale")}
      body={(data) => ({
        day: text(data, "day"),
        title: text(data, "title"),
        price: amountOf(text(data, "price")),
        cost: amountOf(text(data, "cost")) || null,
        open: data.get("open") === "on",
      })}
    >
      <Field label={t("title")}>
        {(p) => (
          <Input
            {...p}
            name="title"
            required
            maxLength={120}
            defaultValue={sale?.title}
            placeholder={t("titleExample")}
            className="h-11"
          />
        )}
      </Field>
      <Field label={t("day")}>
        {(p) => (
          <Input
            {...p}
            name="day"
            type="date"
            required
            defaultValue={sale?.day ?? day}
            className="h-11"
          />
        )}
      </Field>
      <Field label={t("price")}>
        {(p) => <Input {...p} {...amount} name="price" required defaultValue={sale?.price} />}
      </Field>
      <Field label={t("cost")} hint={t("costHint")}>
        {(p) => <Input {...p} {...amount} name="cost" defaultValue={sale?.cost ?? ""} />}
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="open"
          defaultChecked={sale?.open}
          className="size-5 shrink-0 accent-primary"
        />
        {t("open")}
      </label>
    </RowDialog>
  );
}

export function ExpenseDialog({ expense, day }: { expense?: CrmExpense; day: string }) {
  const t = useTranslations("Crm.form");
  const kind = useTranslations("Crm.kinds");
  return (
    <RowDialog
      path="/api/merchant/crm/expenses"
      id={expense?.id}
      name={expense && (expense.note ?? kind(expense.kind))}
      title={t(expense ? "editExpense" : "addExpense")}
      secondary
      body={(data) => ({
        day: text(data, "day"),
        kind: text(data, "kind"),
        note: text(data, "note") || null,
        amount: amountOf(text(data, "amount")),
      })}
    >
      <Field label={t("kind")}>
        {(p) => (
          <select
            {...p}
            name="kind"
            defaultValue={expense?.kind ?? "RENT"}
            className="h-11 rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
          >
            {EXPENSE_KINDS.map((k) => (
              <option key={k} value={k}>
                {kind(k)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("day")}>
        {(p) => (
          <Input
            {...p}
            name="day"
            type="date"
            required
            defaultValue={expense?.day ?? day}
            className="h-11"
          />
        )}
      </Field>
      <Field label={t("amount")}>
        {(p) => <Input {...p} {...amount} name="amount" required defaultValue={expense?.amount} />}
      </Field>
      <Field label={t("note")}>
        {(p) => (
          <Input
            {...p}
            name="note"
            maxLength={120}
            defaultValue={expense?.note ?? ""}
            className="h-11"
          />
        )}
      </Field>
    </RowDialog>
  );
}

/** The sales goal of the month; an empty field takes it away. */
export function GoalForm({ month, goal }: { month: string; goal: string | null }) {
  const t = useTranslations("Crm.goal");
  const { busy, error, send } = useSend();
  const [saved, setSaved] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaved(false);
    const value = amountOf(text(new FormData(e.currentTarget), "goal"));
    setSaved(await send("/api/merchant/crm/goal", "PUT", { month, amount: value || null }));
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t("label")}>
          {(p) => <Input {...p} {...amount} name="goal" defaultValue={goal ?? ""} />}
        </Field>
        <Button type="submit" variant="outline" disabled={busy} className="h-11">
          {t("save")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p role="status" className="text-sm empty:hidden">
        {saved && t("saved")}
      </p>
    </form>
  );
}
