import { describe, expect, it } from "vitest";
import { isTaxId, taxIdLegalType } from "./tax-id";

describe("isTaxId (#469)", () => {
  it("accepts published numbers of large companies", () => {
    for (const taxId of ["9900003611", "9900003871", "9900001881", "1700767721"]) {
      expect(isTaxId(taxId)).toBe(true);
      expect(taxIdLegalType(taxId)).toBe("COMPANY");
    }
    expect(taxIdLegalType("1234567802")).toBe("SOLE_TRADER");
  });

  it("refuses made-up numbers", () => {
    for (const taxId of ["", "1234567890", "1111111111", "9900003621", "9900003613", "990000361"])
      expect(isTaxId(taxId)).toBe(false);
  });
});
