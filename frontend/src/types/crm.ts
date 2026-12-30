import type { Decimal, IsoDate } from "@/types/api";

/** The store's own books (#362), CrmMonthDto of the backend. Amounts are in AZN. */
export const EXPENSE_KINDS = [
  "RENT",
  "SALARY",
  "ADS",
  "DELIVERY",
  "TAX",
  "PACKAGING",
  "OTHER",
] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

export type CrmSale = {
  id: number;
  day: IsoDate;
  title: string;
  price: Decimal;
  /** What the goods cost the store; null when it has not written it. */
  cost: Decimal | null;
  /** An order not handed over yet: in none of the sums. */
  open: boolean;
};

export type CrmExpense = {
  id: number;
  day: IsoDate;
  kind: ExpenseKind;
  note: string | null;
  amount: Decimal;
};

export type CrmMonth = {
  /** 2026-12 */
  month: string;
  sales: CrmSale[];
  expenses: CrmExpense[];
  revenue: Decimal;
  cost: Decimal;
  expensesTotal: Decimal;
  profit: Decimal;
  openOrders: number;
  withoutCost: number;
  belowCost: string[];
  goal: Decimal | null;
  goalLeft: Decimal | null;
  previousRevenue: Decimal | null;
  change: Decimal | null;
  topExpense: { kind: ExpenseKind; amount: Decimal } | null;
};
