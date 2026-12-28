import type { PricingInput, ProductInput } from "@/types/merchant";
import { onForget, PRODUCT_DRAFT_KEY as PREFIX } from "./chat/forget";
import { rebaseDraft } from "./rebase";

/**
 * Product form drafts in localStorage: one for a new product ("new") and one per edited product id, under the id of
 * the store and gone at sign-out (#648), so a refresh or a closed tab loses nothing. Images are kept
 * as downscaled data URLs until the backend upload exists; if the browser runs
 * out of space the draft still lives for this page view.
 */
export type ProductDraft = {
  input: ProductInput;
  /** Steps the merchant finished (1-5); the stepper shows them green. */
  done: number[];
  /** ISO time of the last change, shown as "saved at". */
  savedAt: string | null;
  /** A new product the server already has (#398, #536): the next save changes it. */
  productId?: number;
  /** Key of a create that got no answer (#536): sent again, it does not make a second product. */
  createKey?: string;
  /** An edited product as it was when the first change was made (#528). */
  base?: ProductInput;
  /** The product changed on the server after that, and the form took what was saved there. */
  outdated?: boolean;
};

export const EMPTY_PRICING: PricingInput = Object.freeze({
  laborPerGram: "0",
  laborFixed: "0",
  stonePrice: "0",
  markupPercent: "0",
  minPrice: "",
  maxPrice: "",
}) as PricingInput;

export const EMPTY_INPUT: ProductInput = Object.freeze({
  images: [],
  name: "",
  category: "",
  audience: "UNISEX",
  description: "",
  metal: "",
  fineness: "",
  pricingMode: "FIXED",
  pricing: EMPTY_PRICING,
  variants: [{ key: "v1", size: "", weightGrams: "", price: "", stockStatus: "IN_STOCK" }],
  stones: [],
  docs: [],
}) as ProductInput;

export const EMPTY_PRODUCT_DRAFT: ProductDraft = Object.freeze({
  input: EMPTY_INPUT,
  done: [],
  savedAt: null,
}) as ProductDraft;

/** What the save route says about a product that was saved only in part. */
export type PartialSave = { productId?: number; attached?: Record<string, number> };

/**
 * The draft after a failed save. A product the server has is remembered with its attached photos,
 * so the next save goes on from there (#398, #536). Otherwise the key of the create stays: an
 * earlier try may have made the product. One deleted meanwhile (404) is made again, with a new key.
 */
export function afterFailedSave(
  d: ProductDraft,
  creating: boolean,
  status: number,
  { productId, attached = {} }: PartialSave,
): ProductDraft {
  if (productId) {
    const { images, seenImages } = d.input;
    return {
      ...d,
      ...(creating ? { productId, createKey: undefined } : {}),
      input: {
        ...d.input,
        images: images.map((img) =>
          attached[img.id] ? { ...img, id: `img${attached[img.id]}` } : img,
        ),
        ...(seenImages && { seenImages: [...seenImages, ...Object.values(attached)] }),
      },
    };
  }
  if (!creating || status !== 404) return d;
  return {
    ...d,
    productId: undefined,
    createKey: undefined,
    input: {
      ...d.input,
      // Stored photos went with the product: those still in the browser are sent again.
      images: d.input.images.flatMap((img) =>
        !/^img\d+$/.test(img.id)
          ? img
          : img.url.startsWith("data:")
            ? { ...img, id: `new-${img.id}` }
            : [],
      ),
    },
  };
}

export const STEPS = 5;

type Store = {
  subscribe(cb: () => void): () => void;
  get(): ProductDraft;
  serverSnapshot(): ProductDraft;
  /** True when something is saved for this key (a draft to resume). */
  exists(): boolean;
  update(fn: (d: ProductDraft) => ProductDraft): void;
  clear(): void;
  /** False when the last write did not fit in localStorage. */
  persisted(): boolean;
};

const stores = new Map<string, Entry>();

/** Stores by key with their way to take a newer product from the server. */
type Entry = { store: Store; refresh(initial: ProductInput): void; end(): void };

/** Sign-out: a form that is still open starts empty and can write nothing back. */
onForget(() => {
  const open = [...stores.values()];
  stores.clear();
  open.forEach((entry) => entry.end());
});

/**
 * Draft store for "new" or a product id; the same object for the same key. `initial` is what the
 * server sent for this page view: a newer one replaces the start of the form, and an unsaved
 * edit of a product goes on top of it (#528).
 */
export function productDraft(
  key: string,
  initial: ProductInput = EMPTY_INPUT,
  /** The store of the signed-in seller. */
  owner?: number,
): Store {
  const storageKey = PREFIX + (owner === undefined ? key : `${owner}:${key}`);
  const existing = stores.get(storageKey);
  if (existing) {
    if (initial !== EMPTY_INPUT) existing.refresh(initial);
    return existing.store;
  }
  // A number is a product on the server; "new" and "draft-<id>" are not there yet.
  const edits = /^\d+$/.test(key);
  let first: ProductDraft = {
    input: initial,
    // A new product ("new", or "draft-<id>" from a photo draft, #109) starts at step 1.
    done: key === "new" || key.startsWith("draft-") ? [] : [1, 2, 3, 4],
    savedAt: null,
  };
  let cache: ProductDraft | null = null;
  let ok = true;
  let ended = false;
  const listeners = new Set<() => void>();

  const forget = () => {
    try {
      globalThis.localStorage?.removeItem(storageKey);
    } catch {
      // ignore
    }
  };
  const persist = (d: ProductDraft) => {
    if (ended) return;
    try {
      globalThis.localStorage?.setItem(storageKey, JSON.stringify(d));
      ok = true;
    } catch {
      // Quota (large photos) or private mode: keep it for this page view.
      ok = false;
    }
  };
  // A draft from before #648 does not say whose it is: it is shown to nobody.
  if (owner !== undefined)
    try {
      globalThis.localStorage?.removeItem(PREFIX + key);
    } catch {
      // ignore
    }
  /** The saved edit on top of the product as it is now. */
  const rebased = (d: ProductDraft): ProductDraft => {
    const { input, outdated, clean } = rebaseDraft(d.base, d.input, first.input);
    if (clean) {
      forget();
      return outdated ? { ...first, outdated } : first;
    }
    const next = { ...d, input, base: first.input, outdated: outdated || d.outdated };
    persist(next);
    return next;
  };

  const read = (): ProductDraft => {
    if (cache) return cache;
    try {
      const raw = globalThis.localStorage?.getItem(storageKey);
      const parsed = raw ? (JSON.parse(raw) as Partial<ProductDraft>) : null;
      cache = parsed
        ? {
            input: {
              ...first.input,
              ...parsed.input,
              pricing: { ...first.input.pricing, ...parsed.input?.pricing },
            },
            done: Array.isArray(parsed.done) ? parsed.done.filter((n) => n >= 1 && n <= STEPS) : [],
            savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : null,
            ...(typeof parsed.productId === "number" ? { productId: parsed.productId } : {}),
            ...(typeof parsed.createKey === "string" ? { createKey: parsed.createKey } : {}),
            ...(parsed.base ? { base: parsed.base } : {}),
            ...(parsed.outdated ? { outdated: true } : {}),
          }
        : first;
      if (parsed && edits) cache = rebased(cache);
    } catch {
      cache = first;
    }
    return cache;
  };

  const store: Store = {
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    get: read,
    serverSnapshot: () => first,
    exists() {
      try {
        return globalThis.localStorage?.getItem(storageKey) != null;
      } catch {
        return false;
      }
    },
    update(fn) {
      const now = read();
      cache = {
        ...fn(now),
        ...(edits ? { base: now.base ?? first.input } : {}),
        savedAt: new Date().toISOString(),
      };
      persist(cache);
      listeners.forEach((l) => l());
    },
    clear() {
      cache = null;
      ok = true;
      forget();
      listeners.forEach((l) => l());
    },
    persisted: () => ok,
  };
  let seen = initial;
  stores.set(storageKey, {
    store,
    end() {
      ended = true;
      cache = first;
      listeners.forEach((l) => l());
    },
    // Called while the form renders: it reads the new state right after, so nobody is notified.
    refresh(next) {
      if (next === seen) return;
      seen = next;
      const unsaved = cache?.savedAt ? cache : null;
      first = { ...first, input: next };
      if (!unsaved) cache = null;
      else if (edits) cache = rebased(unsaved);
    },
  });
  return store;
}

/** First step that is not finished yet; the merchant cannot jump past it. */
export function firstOpenStep(done: readonly number[]): number {
  for (let s = 1; s <= STEPS; s++) if (!done.includes(s)) return s;
  return STEPS;
}
