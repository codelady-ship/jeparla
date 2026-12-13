import { describe, expect, it } from "vitest";
import { notificationHref, parseTarget, targetReached } from "./price-alerts";

const AZN = (amount: string) => ({ amount, currency: "AZN" as const });
const SITE = "https://jeparla.az";

describe("parseTarget", () => {
  it("reads dots, commas and spaces as a two-decimal amount", () => {
    expect(parseTarget("120", AZN("150.00"))).toEqual({ ok: true, amount: "120.00" });
    expect(parseTarget(" 1 120,5 ", AZN("1500.00"))).toEqual({ ok: true, amount: "1120.50" });
  });

  it("rejects text, zero, negative and three decimals", () => {
    for (const raw of ["", "abc", "0", "-5", "10.555", "1e3"]) {
      expect(parseTarget(raw, AZN("150.00"))).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("asks for a target below the current price", () => {
    expect(parseTarget("150", AZN("150.00"))).toEqual({ ok: false, error: "notBelow" });
    expect(parseTarget("149.99", AZN("150.00"))).toEqual({ ok: true, amount: "149.99" });
  });
});

describe("targetReached", () => {
  it("compares exact decimals in the same currency", () => {
    expect(targetReached(AZN("95.00"), AZN("95.00"))).toBe(true);
    expect(targetReached(AZN("95.00"), AZN("95.01"))).toBe(false);
    expect(targetReached(AZN("95.00"), { amount: "90.00", currency: "USD" })).toBe(false);
  });
});

describe("notificationHref", () => {
  it("keeps site paths without the locale", () => {
    expect(notificationHref("/products/uzuk", SITE)).toBe("/products/uzuk");
    expect(notificationHref("/az/products/uzuk", SITE)).toBe("/products/uzuk");
    expect(notificationHref(`${SITE}/ru/products/uzuk?x=1`, SITE)).toBe("/products/uzuk?x=1");
  });

  it("does not follow other sites", () => {
    expect(notificationHref(null, SITE)).toBeNull();
    expect(notificationHref("https://evil.example/x", SITE)).toBeNull();
    expect(notificationHref("//evil.example/x", SITE)).toBeNull();
  });
});
