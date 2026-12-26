import { beforeEach, describe, expect, it } from "vitest";
import { fieldErrors } from "@/lib/auth/schemas";
import { firstOpenStep, sellerDraft } from "./draft";
import { normalizePhone, storeStep } from "./schemas";

beforeEach(() => {
  localStorage.clear();
  sellerDraft.clear();
});

describe("normalizePhone", () => {
  it("accepts common Azerbaijani mobile formats", () => {
    expect(normalizePhone("050 123 45 67")).toBe("+994501234567");
    expect(normalizePhone("+994 (55) 123-45-67")).toBe("+994551234567");
    expect(normalizePhone("701234567")).toBe("+994701234567");
  });
  it("rejects landlines, short numbers and unknown codes", () => {
    expect(normalizePhone("012 345 67 89")).toBeNull();
    expect(normalizePhone("050 123")).toBeNull();
    expect(normalizePhone("+994 33 123 45 67")).toBeNull();
  });
});

describe("store step", () => {
  const ok = {
    storeName: "Ayzer",
    whatsapp: "0501234567",
    city: "Baki",
    address: "Nizami kuc. 10",
    legalType: "SOLE_TRADER",
    taxId: "1234567802",
    codeAccepted: true,
  };
  it("passes a complete store", () => {
    expect(storeStep.safeParse(ok).success).toBe(true);
  });
  it("checks the VOEN", () => {
    const r = storeStep.safeParse({ ...ok, taxId: "12345" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error)).toEqual({ taxId: "taxIdInvalid" });
  });
  it("needs the VOEN only from a seller of precious jewellery (#317)", () => {
    for (const sellerKind of [undefined, "PRECIOUS", "MIXED"]) {
      const r = storeStep.safeParse({ ...ok, sellerKind, taxId: "" });
      expect(r.success).toBe(false);
      if (!r.success) expect(fieldErrors(r.error)).toEqual({ taxId: "taxIdInvalid" });
    }
    expect(storeStep.safeParse({ ...ok, sellerKind: "FASHION", taxId: "" }).success).toBe(true);
    expect(storeStep.safeParse({ ...ok, sellerKind: "FASHION", taxId: " " }).success).toBe(true);
    expect(storeStep.safeParse({ ...ok, sellerKind: "FASHION" }).success).toBe(true);
    // A VOEN that is given is still checked.
    const r = storeStep.safeParse({ ...ok, sellerKind: "FASHION", taxId: "12345" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error)).toEqual({ taxId: "taxIdInvalid" });
  });
});

describe("draft", () => {
  it("persists across reads and never holds a password", () => {
    sellerDraft.update((d) => ({
      ...d,
      account: { name: "Aysel", phone: "0501234567" },
      done: [1],
    }));
    expect(JSON.parse(localStorage.getItem("jeparla-seller-draft") ?? "{}")).toMatchObject({
      account: { name: "Aysel" },
      done: [1],
    });
    expect(localStorage.getItem("jeparla-seller-draft")).not.toMatch(/password/i);
  });
  it("finds the first open step", () => {
    expect(firstOpenStep([])).toBe(1);
    expect(firstOpenStep([2])).toBe(1);
    expect(firstOpenStep([1])).toBe(2);
    expect(firstOpenStep([1, 2])).toBe(2);
  });
  /** What the four-step wizard before #562 left in a browser. */
  const old = {
    account: { name: "Aysel", phone: "+994501234567" },
    store: { storeName: "Ayzer", whatsapp: "0501234567", city: "Baki", legalType: "COMPANY" },
    product: { productName: "Uzuk" },
    photos: [{ id: "p1", name: "a.jpg", url: "data:image/jpeg;base64,AAAA" }],
    done: [1, 2, 3],
  };
  it("keeps the account and store of an older, longer draft and drops the rest", () => {
    localStorage.setItem("jeparla-seller-draft", JSON.stringify(old));
    const d = sellerDraft.get();
    expect(d).toMatchObject({ account: old.account, store: old.store, done: [1, 2] });
    expect(d.submitted).toBe(false);
    expect(d).not.toHaveProperty("photos");
  });
  it("counts an older draft whose store was saved as signed up", () => {
    localStorage.setItem(
      "jeparla-seller-draft",
      JSON.stringify({ ...old, accountCreated: true, storeSaved: true }),
    );
    expect(sellerDraft.get().submitted).toBe(true);
  });
});
