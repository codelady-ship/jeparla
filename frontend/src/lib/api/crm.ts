import { userFetch } from "@/lib/auth/backend";
import type { CrmMonth } from "@/types/crm";
import { USING_MOCK } from "./mode";

/** Sample month, shown with the "sample data" mark. */
const sample = (month: string): CrmMonth => ({
  month,
  sales: [
    { id: 3, day: `${month}-12`, title: "Nur", price: "420.00", cost: null, open: true },
    { id: 2, day: `${month}-08`, title: "Leyla", price: "640.00", cost: "455.00", open: false },
    { id: 1, day: `${month}-03`, title: "Xəzər", price: "180.00", cost: "195.00", open: false },
  ],
  expenses: [
    { id: 2, day: `${month}-05`, kind: "RENT", note: null, amount: "90.00" },
    { id: 1, day: `${month}-02`, kind: "ADS", note: "Instagram", amount: "35.00" },
  ],
  revenue: "820.00",
  cost: "650.00",
  expensesTotal: "125.00",
  profit: "45.00",
  openOrders: 1,
  withoutCost: 0,
  belowCost: ["Xəzər"],
  goal: "1500.00",
  goalLeft: "680.00",
  previousRevenue: "700.00",
  change: "120.00",
  topExpense: { kind: "RENT", amount: "90.00" },
});

/** GET /api/v1/merchant/crm: one month of the signed-in seller's own books (#362). */
export const crmMonth = async (month: string): Promise<CrmMonth> =>
  USING_MOCK ? sample(month) : userFetch<CrmMonth>("/merchant/crm", { query: { month } });
