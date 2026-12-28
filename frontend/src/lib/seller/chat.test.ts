import { beforeEach, describe, expect, it } from "vitest";
import {
  checkStore,
  keepSignup,
  keptSignup,
  nextStep,
  NO_TAX_ID,
  readSignup,
  toStore,
} from "./chat";
import { isTaxId } from "./tax-id";

/** A made-up number with a right check digit. */
const TAX_ID = Array.from({ length: 90 }, (_, i) => `100000${String(i + 10)}`)
  .flatMap((s) => Array.from({ length: 10 }, (_, d) => `${s}${d}2`))
  .find(isTaxId)!;

const full = {
  name: "Test Satıcı",
  phone: "+994500000000",
  kind: "PRECIOUS",
  storeName: "Test mağaza",
  city: "Bakı",
  address: "Test küçəsi 1",
  taxId: TAX_ID,
};

describe("sign-up chat", () => {
  it("asks in order and skips what is known", () => {
    expect(nextStep({}, false)).toBe("name");
    expect(nextStep({ name: "a", phone: "b" }, false)).toBe("password");
    expect(nextStep({ name: "a", phone: "b" }, true)).toBe("kind");
    expect(nextStep(full, true)).toBe("review");
    // Back after a reload the phone is not known any more: it is asked for.
    expect(nextStep({ ...full, phone: undefined }, true)).toBe("whatsapp");
  });

  it("only a bijouterie store may have no VOEN, also after the kind changed", () => {
    expect(readSignup("taxId", NO_TAX_ID, { kind: "PRECIOUS" })).toEqual({ error: "taxIdNeeded" });
    expect(readSignup("taxId", NO_TAX_ID, { kind: "MIXED" })).toEqual({ error: "taxIdNeeded" });
    expect(readSignup("taxId", NO_TAX_ID, { kind: "FASHION" })).toEqual({
      answers: { taxId: NO_TAX_ID },
    });
    const none = { ...full, kind: "FASHION", taxId: NO_TAX_ID };
    expect(nextStep(none, true)).toBe("legalType");
    expect(nextStep({ ...none, kind: "PRECIOUS" }, true)).toBe("taxId");
    expect(readSignup("taxId", "1234567890", { kind: "PRECIOUS" })).toEqual({
      error: "taxIdInvalid",
    });
  });

  it("explains the VOEN to a seller who has none, and wants a real address", () => {
    for (const text of ["yoxdur", "VÖEN yoxdur", "necə edim?", "sonra yazaram", "bilmirəm"])
      expect(readSignup("taxId", text, { kind: "PRECIOUS" }), text).toEqual({
        error: "taxIdMissing",
      });
    expect(readSignup("taxId", "yoxdur", { kind: "FASHION" })).toEqual({
      answers: { taxId: NO_TAX_ID },
    });
    expect(readSignup("address", "yoxdur", {})).toEqual({ error: "addressNeeded" });
  });

  it("reads the city and the address from one message", () => {
    expect(readSignup("city", "bakı, Nizami küçəsi 10", {})).toEqual({
      answers: { city: "Bakı", address: "Nizami küçəsi 10" },
    });
    expect(readSignup("city", "Gəncə", {})).toEqual({ answers: { city: "Gəncə" } });
    expect(readSignup("city", "Paris", {})).toEqual({ error: "kindAgain" });
  });

  it("the store is never complete without the seller's own tick", () => {
    expect(checkStore(full, false).success).toBe(false);
    expect(checkStore(full, true).error?.issues ?? []).toEqual([]);
    expect(toStore(full, true)).toMatchObject({ whatsapp: full.phone, legalType: "SOLE_TRADER" });
  });
});

describe("what stays in the browser", () => {
  beforeEach(() => localStorage.clear());
  it("is nothing personal", () => {
    keepSignup(full);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/Satıcı|99450|küçəsi|100000/);
    expect(keptSignup()).toEqual({ kind: "PRECIOUS", storeName: "Test mağaza", city: "Bakı" });
  });
});
