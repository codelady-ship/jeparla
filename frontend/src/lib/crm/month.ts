import type { CrmMonth, ExpenseKind } from "@/types/crm";

const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;

/** Today's month in Baku, as 2026-12. */
export const thisMonth = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit" })
    .format(now)
    .slice(0, 7);

/** The month asked for in the address, or this one. */
export const parseMonth = (raw: string | string[] | undefined, now = new Date()) =>
  typeof raw === "string" && MONTH.test(raw) ? raw : thisMonth(now);

export function moveMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** One sentence of the result; the texts are in Crm.notes, the amounts still have to be formatted. */
export type Note =
  | { key: "nothing" }
  | { key: "sold"; count: number; amount: string }
  | { key: "more" | "less"; amount: string }
  | { key: "same" }
  | { key: "profit" | "loss" | "zero"; amount: string }
  | { key: "withoutCost"; count: number }
  | { key: "belowCost"; count: number; names: string }
  | { key: "topExpense"; kind: ExpenseKind; amount: string }
  | { key: "goalLeft" | "goalReached"; amount: string }
  | { key: "open"; count: number };

const NAMES = 5;
const isZero = (d: string) => /^-?0*(\.0*)?$/.test(d);
const abs = (d: string) => d.replace(/^-/, "");

/** What an accountant would say about the month, from the numbers only: nothing is guessed. */
export function monthNotes(m: CrmMonth): Note[] {
  const sold = m.sales.filter((s) => !s.open).length;
  const notes: Note[] = [];
  if (sold === 0 && m.expenses.length === 0) notes.push({ key: "nothing" });
  else {
    if (sold > 0) notes.push({ key: "sold", count: sold, amount: m.revenue });
    if (m.change !== null)
      notes.push(
        isZero(m.change)
          ? { key: "same" }
          : { key: m.change.startsWith("-") ? "less" : "more", amount: abs(m.change) },
      );
    notes.push({
      key: isZero(m.profit) ? "zero" : m.profit.startsWith("-") ? "loss" : "profit",
      amount: abs(m.profit),
    });
    if (m.withoutCost > 0) notes.push({ key: "withoutCost", count: m.withoutCost });
    if (m.belowCost.length > 0) {
      const rest = m.belowCost.length > NAMES ? ", ..." : "";
      notes.push({
        key: "belowCost",
        count: m.belowCost.length,
        names: m.belowCost.slice(0, NAMES).join(", ") + rest,
      });
    }
    if (m.topExpense) notes.push({ key: "topExpense", ...m.topExpense });
  }
  if (m.goal !== null && m.goalLeft !== null)
    notes.push(
      isZero(m.goalLeft)
        ? { key: "goalReached", amount: m.goal }
        : { key: "goalLeft", amount: m.goalLeft },
    );
  if (m.openOrders > 0) notes.push({ key: "open", count: m.openOrders });
  return notes;
}

/** "1250,5" or "1 250.50" as the API wants it; what is no amount is left as it is, for the API to refuse. */
export const amountOf = (raw: string) => raw.replace(/\s/g, "").replace(",", ".");
