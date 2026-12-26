import type { StoreStep } from "./schemas";

/**
 * Wizard draft in localStorage so Back, refresh and a closed tab lose nothing.
 * The password is never stored: it lives in memory only.
 */
export type SellerDraft = {
  account: { name: string; phone: string };
  store: StoreStep;
  /** Steps the seller finished (1-2); the stepper shows them green. */
  done: number[];
  /** How many documents the API kept from the last screen (#535). */
  docsSent: number;
  /** The account exists; with `submitted` false only the store is left to send (#533). */
  accountCreated: boolean;
  /** The store was saved: /sell shows the congratulations screen. */
  submitted: boolean;
};

export const EMPTY_DRAFT: SellerDraft = Object.freeze({
  account: { name: "", phone: "" },
  store: {
    storeName: "",
    whatsapp: "",
    city: "",
    address: "",
    legalType: "SOLE_TRADER",
    sellerKind: "PRECIOUS",
    taxId: "",
    codeAccepted: false,
  },
  done: [],
  docsSent: 0,
  accountCreated: false,
  submitted: false,
}) as SellerDraft;

const KEY = "jeparla-seller-draft";
let cache: SellerDraft | null = null;
const listeners = new Set<() => void>();

function read(): SellerDraft {
  if (cache) return cache;
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    // Drafts of the longer wizard before #562 also hold a product, photos and `storeSaved`.
    const parsed = raw ? (JSON.parse(raw) as Partial<SellerDraft> & { storeSaved?: boolean }) : {};
    const accountCreated = parsed.accountCreated === true;
    cache = {
      account: { ...EMPTY_DRAFT.account, ...parsed.account },
      store: { ...EMPTY_DRAFT.store, ...parsed.store },
      done: Array.isArray(parsed.done) ? parsed.done.filter((n) => n === 1 || n === 2) : [],
      docsSent: Number(parsed.docsSent) || 0,
      accountCreated,
      submitted: parsed.submitted === true || (accountCreated && parsed.storeSaved === true),
    };
  } catch {
    cache = EMPTY_DRAFT;
  }
  return cache;
}

function write(next: SellerDraft) {
  cache = next;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode: keep it for this page view.
  }
  listeners.forEach((l) => l());
}

export const sellerDraft = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  get: read,
  serverSnapshot: () => EMPTY_DRAFT,
  update(fn: (d: SellerDraft) => SellerDraft) {
    write(fn(read()));
  },
  clear() {
    cache = null;
    try {
      globalThis.localStorage?.removeItem(KEY);
    } catch {
      // ignore
    }
    listeners.forEach((l) => l());
  },
};

/** First step that is not finished yet; the seller cannot jump past it. */
export function firstOpenStep(done: readonly number[]): number {
  return done.includes(1) ? 2 : 1;
}
