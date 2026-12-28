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

  it("every store may have no VOEN, and then the legal form is asked (#638)", () => {
    for (const kind of ["PRECIOUS", "MIXED", "FASHION"]) {
      for (const text of [NO_TAX_ID, "yoxdur", "VÖEN yoxdur", "sonra yazaram", "нет", "no"])
        expect(readSignup("taxId", text, { kind }), text).toEqual({
          answers: { taxId: NO_TAX_ID },
        });
      expect(readSignup("taxId", "1234567890", { kind })).toEqual({ error: "taxIdInvalid" });
      expect(nextStep({ ...full, kind, taxId: NO_TAX_ID }, true)).toBe("legalType");
      const answers = { ...full, kind, taxId: NO_TAX_ID, legalType: "SOLE_TRADER" };
      expect(nextStep(answers, true)).toBe("review");
      expect(checkStore(answers, true).success).toBe(true);
    }
  });

  it("wants a real address", () => {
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
