import { describe, expect, it } from "vitest";
import { bakuDateTime, doneKey, intakePromised, readyBy, timeLeft } from "./intake";

describe("catalog intake times", () => {
  it("adds 24 hours and shows Baku time, also over midnight", () => {
    expect(readyBy("2026-12-15T10:00:00Z")).toBe("2026-12-16T10:00:00.000Z");
    expect(bakuDateTime("2026-12-15T10:05:59.123456Z")).toBe("15.12.2026, 14:05");
    expect(bakuDateTime("2026-12-31T21:00:00Z")).toBe("01.01.2027, 01:00");
  });

  it("counts started hours left and full hours late", () => {
    const deadline = "2026-12-16T10:00:00Z";
    const at = (iso: string) => timeLeft(deadline, new Date(iso));
    expect(at("2026-12-15T10:00:00Z")).toEqual({ overdue: false, hours: 24 });
    expect(at("2026-12-16T09:40:00Z")).toEqual({ overdue: false, hours: 1 });
    expect(at("2026-12-16T10:30:00Z")).toEqual({ overdue: true, hours: 0 });
    expect(at("2026-12-16T13:30:00Z")).toEqual({ overdue: true, hours: 3 });
  });
});

describe("intakePromised", () => {
  it("is on unless the setting says false", () => {
    for (const on of [undefined, "", "true"]) expect(intakePromised(on)).toBe(true);
    for (const off of ["false", " FALSE "]) expect(intakePromised(off)).toBe(false);
  });
});

describe("doneKey", () => {
  it("says what happened to the saved product", () => {
    expect(doneKey("DRAFT", false)).toBe("DRAFT");
    expect(doneKey("DRAFT", true)).toBe("REQUESTED");
    expect(doneKey("IN_REVIEW", false)).toBe("IN_REVIEW");
    // A price change of a live product (the screen had no text for it before).
    expect(doneKey("APPROVED", false)).toBe("APPROVED");
    expect(doneKey("RETURNED", false)).toBe("KEPT");
    expect(doneKey("INACTIVE", false)).toBe("KEPT");
  });
});
