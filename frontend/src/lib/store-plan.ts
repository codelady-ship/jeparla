import { z } from "zod";
import type { IsoDate } from "@/types/api";

/**
 * Store plans (#397): FREE or PREMIUM and the day the period ends, a plain Baku calendar day
 * (yyyy-MM-dd). Nothing is hidden, limited or charged when it ends. The backend decides
 * (store/StorePlanPeriod, plan/AdminStorePlanService); this is only how it is shown.
 */
export const STORE_PLANS = ["FREE", "PREMIUM"] as const;
export type StorePlan = (typeof STORE_PLANS)[number];

export type PlanPeriod = {
  plan: StorePlan;
  planEndsOn: string;
  /** When the seller asked for PREMIUM, while the request is open. */
  planRequestedAt: IsoDate | null;
};

/** "Ends soon", as the notice to the admins (plan/StorePlanNotices.DAYS_BEFORE). */
export const ENDING_SOON_DAYS = 7;
/** Advice to a new seller, not a limit. */
export const PRODUCT_GOAL = 30;
export const PLAN_NOTE_MAX = 500;
const MAX_YEARS_AHEAD = 5;

/** Baku calendar day of a moment; Baku has no summer time. */
export const bakuDay = (at: Date) =>
  new Date(at.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** 0 on the last day, negative after it. */
export const daysLeft = (endsOn: string, today: string) =>
  Math.round((utc(endsOn) - utc(today)) / 86_400_000);

export const addDays = (day: string, days: number) =>
  new Date(utc(day) + days * 86_400_000).toISOString().slice(0, 10);

/** Calendar months, clamped to the month's last day as java.time does (31 Jan + 1 = 28 Feb). */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** The free month of a store that joined at `joinedAt`. */
export const freeEnd = (joinedAt: IsoDate) => addMonths(bakuDay(new Date(joinedAt)), 1);

export const PLAN_FILTERS = ["ALL", "FREE", "PREMIUM", "ENDING", "ENDED", "REQUESTED"] as const;
export type PlanFilter = (typeof PLAN_FILTERS)[number];

export function matchesPlan(row: PlanPeriod, filter: PlanFilter, today: string): boolean {
  const left = daysLeft(row.planEndsOn, today);
  switch (filter) {
    case "ALL":
      return true;
    case "ENDING":
      return left > 0 && left <= ENDING_SOON_DAYS;
    case "ENDED":
      return left <= 0;
    case "REQUESTED":
      return row.planRequestedAt !== null;
    default:
      return row.plan === filter;
  }
}

/**
 * PUT /api/v1/admin/stores/{id}/plan. The join day a FREE period may not end before, and whether a
 * past premium end is the one the store already has, are known to the backend only.
 */
export const planSchema = z
  .object({
    plan: z.enum(STORE_PLANS),
    planEndsOn: z.iso.date("required"),
    note: z.string().trim().max(PLAN_NOTE_MAX, "tooLong").optional(),
  })
  .superRefine(({ planEndsOn }, ctx) => {
    if (planEndsOn > addMonths(bakuDay(new Date()), MAX_YEARS_AHEAD * 12))
      ctx.addIssue({ code: "custom", path: ["planEndsOn"], message: "planEnd" });
  });

/**
 * The form of a store with this plan: no new premium end in the past. Saving an ended one as it is
 * only closes the seller's request (#416).
 */
export const planSchemaFor = (now: { plan: StorePlan; planEndsOn: string }) =>
  planSchema.superRefine(({ plan, planEndsOn }, ctx) => {
    const same = plan === now.plan && planEndsOn === now.planEndsOn;
    if (plan === "PREMIUM" && !same && planEndsOn < bakuDay(new Date()))
      ctx.addIssue({ code: "custom", path: ["planEndsOn"], message: "planEnd" });
  });
