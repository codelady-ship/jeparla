import { fold } from "@/lib/merchant/autofill";
import { SIGNUP_CHAT_KEY as KEY } from "@/lib/merchant/chat/forget";
import { cleanMessage } from "@/lib/merchant/chat/understand";
import { SELLER_KINDS, type SellerKind } from "@/types/merchant";
import { CITIES } from "./cities";
import { accountStep, normalizePhone, storeStep, taxIdRequired, type StoreStep } from "./schemas";
import { isTaxId, taxIdLegalType } from "./tax-id";

/**
 * The sign-up chat (#611) without the screen: which question comes next and whether an answer is one. The rules are
 * those of the sign-up form (`schemas.ts`). The password is never an answer here: it has its own field.
 */
export const SIGNUP_STEPS = [
  "name",
  "phone",
  "password",
  "kind",
  "storeName",
  "city",
  "address",
  "taxId",
  "legalType",
  "whatsapp",
] as const;
export type SignupStep = (typeof SIGNUP_STEPS)[number];
export type SignupAnswers = Partial<Record<Exclude<SignupStep, "password">, string>>;

/** "I have no VOEN", possible for a bijouterie store only. */
export const NO_TAX_ID = "-";

const needsLegalType = (a: SignupAnswers) => a.taxId === NO_TAX_ID;

/** The first question without a usable answer; "review" when all are there. */
export function nextStep(a: SignupAnswers, hasAccount: boolean): SignupStep | "review" {
  for (const step of SIGNUP_STEPS) {
    if (step === "password") {
      if (!hasAccount) return step;
      continue;
    }
    if (hasAccount && (step === "name" || step === "phone")) continue;
    if (step === "legalType" && !needsLegalType(a)) continue;
    // The phone of the account is the store's WhatsApp until the seller says another one.
    if (step === "whatsapp" && a.phone) continue;
    // A store of gold needs the number, whatever was said before the kind changed.
    if (step === "taxId" && a.taxId === NO_TAX_ID && taxIdRequired(a.kind)) return step;
    if (!a[step]) return step;
  }
  return "review";
}

type Read = { answers: SignupAnswers } | { error: string };

/** Reads a typed answer; an error is a key of the form's error texts or of Chat.signup. */
export function readSignup(step: SignupStep, raw: string, a: SignupAnswers): Read {
  const text = cleanMessage(raw).replace(/\n/g, " ");
  const plain = fold(text);
  const firstError = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
    r.success ? null : (r.error?.issues[0]?.message ?? "server");
  switch (step) {
    case "name": {
      const error = firstError(accountStep.shape.name.safeParse(text));
      return error ? { error } : { answers: { name: text } };
    }
    case "phone":
    case "whatsapp": {
      const phone = normalizePhone(text);
      return phone ? { answers: { [step]: phone } } : { error: "phoneInvalid" };
    }
    case "kind":
      return (SELLER_KINDS as readonly string[]).includes(text)
        ? { answers: { kind: text } }
        : { error: "kindAgain" };
    case "storeName":
      if (text.length < 2) return { error: "storeNameShort" };
      return text.length > 80 ? { error: "nameLong" } : { answers: { storeName: text } };
    case "city": {
      const city = CITIES.find((c) => {
        const name = fold(c);
        return plain === name || new RegExp(`^${name}(?!\\p{L})`, "u").test(plain);
      });
      if (!city) return { error: "kindAgain" };
      // "Bakı, Nizami küçəsi 10": the rest is the address already.
      const rest = text.slice(city.length).replace(/^[\s,.:;-]+/, "");
      return { answers: { city, ...(rest.length >= 5 && !a.address ? { address: rest } : {}) } };
    }
    case "address":
      if (
        /^(?:yox(?:dur?)?|bilmirem|sonra(?:\s+yazaram)?|no address|нет(?: адреса)?)[.!]*$/u.test(
          plain,
        )
      )
        return { error: "addressNeeded" };
      if (text.length < 5) return { error: "addressShort" };
      return text.length > 200 ? { error: "addressLong" } : { answers: { address: text } };
    case "taxId": {
      if (text === NO_TAX_ID)
        return taxIdRequired(a.kind) ? { error: "taxIdNeeded" } : { answers: { taxId: text } };
      // "yoxdur", "sonra yazaram": not a mistyped number, so say what the number is for.
      if (!/\d/.test(text)) {
        if (taxIdRequired(a.kind)) return { error: "taxIdMissing" };
        if (/(?<!\p{L})(?:yox|no|нет)/u.test(plain)) return { answers: { taxId: NO_TAX_ID } };
      }
      const digits = text.replace(/[\s-]/g, "");
      return isTaxId(digits) ? { answers: { taxId: digits } } : { error: "taxIdInvalid" };
    }
    case "legalType":
      return text === "COMPANY" || text === "SOLE_TRADER"
        ? { answers: { legalType: text } }
        : { error: "kindAgain" };
    case "password":
      return { error: "server" };
  }
}

/** The store application as /api/merchant/store takes it. `codeAccepted` is the seller's own tick. */
export function toStore(a: SignupAnswers, codeAccepted: boolean): StoreStep {
  const taxId = a.taxId === NO_TAX_ID ? "" : (a.taxId ?? "");
  return {
    storeName: a.storeName ?? "",
    whatsapp: a.whatsapp ?? a.phone ?? "",
    city: a.city ?? "",
    address: a.address ?? "",
    legalType: taxId ? taxIdLegalType(taxId) : ((a.legalType ?? "") as StoreStep["legalType"]),
    sellerKind: a.kind as SellerKind,
    taxId,
    codeAccepted,
  };
}

export const checkStore = (a: SignupAnswers, codeAccepted: boolean) =>
  storeStep.safeParse(toStore(a, codeAccepted));

/** Kept in this browser until the store is sent: nothing personal (no name, phone, address, VOEN or password). */
const KEPT = ["kind", "storeName", "city"] as const;

export function keepSignup(a: SignupAnswers) {
  try {
    const kept = Object.fromEntries(KEPT.filter((k) => a[k]).map((k) => [k, a[k]]));
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Private mode: the answers live for this page view.
  }
}
export function keptSignup(): SignupAnswers {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    const out: SignupAnswers = {};
    for (const k of KEPT) {
      const value = raw[k];
      const read = typeof value === "string" ? readSignup(k, value, out) : null;
      if (read && "answers" in read) Object.assign(out, read.answers);
    }
    return out;
  } catch {
    return {};
  }
}
export function forgetSignup() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
