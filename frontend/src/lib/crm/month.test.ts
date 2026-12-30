import { expect, it } from "vitest";
import type { CrmMonth } from "@/types/crm";
import { amountOf, monthNotes, moveMonth, parseMonth } from "./month";

const empty: CrmMonth = {
  month: "2026-12",
  sales: [],
  expenses: [],
  revenue: "0.00",
  cost: "0.00",
  expensesTotal: "0.00",
  profit: "0.00",
  openOrders: 0,
  withoutCost: 0,
  belowCost: [],
  goal: null,
  goalLeft: null,
  previousRevenue: null,
  change: null,
  topExpense: null,
};
const sale = (id: number, open = false) => ({
  id,
  day: "2026-12-01",
  title: `S${id}`,
  price: "10.00",
  cost: null,
  open,
});

it("reads the month of the address, else this month in Baku", () => {
  const now = new Date("2026-12-31T21:00:00Z"); // already January there
  expect(parseMonth("2026-05", now)).toBe("2026-05");
  for (const bad of [undefined, "2026-13", "x", ["2026-05"]])
    expect(parseMonth(bad, now)).toBe("2027-01");
  expect([moveMonth("2026-12", 1), moveMonth("2026-01", -1)]).toEqual(["2027-01", "2025-12"]);
});

it("says nothing about an empty month but that it is empty", () => {
  expect(monthNotes(empty)).toEqual([{ key: "nothing" }]);
});

it("does not count an open order as a sale", () => {
  expect(monthNotes({ ...empty, sales: [sale(1, true)], openOrders: 1 })).toEqual([
    { key: "nothing" },
    { key: "open", count: 1 },
  ]);
});

it("tells loss, missing costs, sales below cost and the goal", () => {
  const notes = monthNotes({
    ...empty,
    sales: [sale(1), sale(2)],
    revenue: "20.00",
    profit: "-5.50",
    withoutCost: 1,
    belowCost: ["a", "b", "c", "d", "e", "f"],
    goal: "100.00",
    goalLeft: "80.00",
    change: "-30.00",
    topExpense: { kind: "ADS", amount: "7.00" },
  });
  expect(notes).toEqual([
    { key: "sold", count: 2, amount: "20.00" },
    { key: "less", amount: "30.00" },
    { key: "loss", amount: "5.50" },
    { key: "withoutCost", count: 1 },
    { key: "belowCost", count: 6, names: "a, b, c, d, e, ..." },
    { key: "topExpense", kind: "ADS", amount: "7.00" },
    { key: "goalLeft", amount: "80.00" },
  ]);
});

it("tells a reached goal and an unchanged month", () => {
  const keys = monthNotes({
    ...empty,
    sales: [sale(1)],
    goal: "10.00",
    goalLeft: "0.00",
    change: "0.00",
    profit: "0.00",
  }).map((n) => n.key);
  expect(keys).toEqual(["sold", "same", "zero", "goalReached"]);
});

it("takes a comma and spaces in an amount", () => {
  expect(amountOf(" 1 250,50 ")).toBe("1250.50");
});
