import { describe, expect, it } from "vitest";
import { addMonths, bakuDay, daysLeft, freeEnd, matchesPlan, planSchemaFor } from "./store-plan";

describe("store plan (#397)", () => {
  it("counts days and months on the Baku calendar", () => {
    expect(bakuDay(new Date("2026-12-14T20:30:00Z"))).toBe("2026-12-15");
    expect(freeEnd("2026-12-14T20:30:00Z")).toBe("2027-01-15");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-12-15", 12)).toBe("2027-12-15");
    expect(daysLeft("2027-01-15", "2026-12-15")).toBe(31);
    expect(daysLeft("2026-12-15", "2026-12-15")).toBe(0);
    expect(daysLeft("2026-12-10", "2026-12-15")).toBe(-5);
  });

  it("filters by plan, by the end and by an open request", () => {
    const today = "2026-12-15";
    const row = (planEndsOn: string, planRequestedAt: string | null = null) =>
      ({ plan: "FREE", planEndsOn, planRequestedAt }) as const;
    expect(matchesPlan(row("2026-12-22"), "ENDING", today)).toBe(true);
    expect(matchesPlan(row("2026-12-23"), "ENDING", today)).toBe(false);
    // The last day counts as ended, as the notice to the admins does.
    expect(matchesPlan(row("2026-12-15"), "ENDED", today)).toBe(true);
    expect(matchesPlan(row("2026-12-15"), "ENDING", today)).toBe(false);
    expect(matchesPlan(row("2026-12-16"), "PREMIUM", today)).toBe(false);
    expect(matchesPlan(row("2026-12-16"), "REQUESTED", today)).toBe(false);
    expect(matchesPlan(row("2026-12-16", "2026-12-15T08:00:00Z"), "REQUESTED", today)).toBe(true);
  });

  it("refuses a past premium end and a mistyped year, but not a past free end", () => {
    const yesterday = bakuDay(new Date(Date.now() - 86_400_000));
    const ended = bakuDay(new Date(Date.now() - 5 * 86_400_000));
    const ok = (plan: string, planEndsOn: string) =>
      planSchemaFor({ plan: "PREMIUM", planEndsOn: ended }).safeParse({ plan, planEndsOn }).success;
    expect(ok("PREMIUM", yesterday)).toBe(false);
    // Saved as it is: only the request is closed (#416).
    expect(ok("PREMIUM", ended)).toBe(true);
    expect(ok("PREMIUM", bakuDay(new Date()))).toBe(true);
    expect(ok("FREE", yesterday)).toBe(true);
    expect(ok("FREE", "2207-01-15")).toBe(false);
    expect(ok("FREE", "")).toBe(false);
  });
});
