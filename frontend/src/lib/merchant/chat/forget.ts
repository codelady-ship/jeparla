import { onSignedOut } from "@/lib/auth/tabs";

/**
 * What the seller chats (#611) and the product form leave in this browser goes at sign-out, so the next person who uses it does not get it.
 * The photos and their values are private drafts on the server and come back with the next sign-in. Kept apart from the
 * chat itself: the account menu loads this and nothing more.
 */
export const PRODUCT_CHAT_KEY = "jeparla-product-chat:";
/** Then the store's id and the product: unfinished product forms (#648). */
export const PRODUCT_DRAFT_KEY = "jeparla-product-draft:";
export const SIGNUP_CHAT_KEY = "jeparla-signup-chat";
/** The take-over link of a sample page (#646), in the session storage of its tab. */
export const SAMPLE_LINK_KEY = "jeparla-sample-link";

let times = 0;
const listeners = new Set<() => void>();

/** Calls back at every sign-out: for what lives in memory (open chats, photos that wait for their upload). */
export function onForget(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Changes with every sign-out: a hidden page that keeps its state starts again. */
export const timesForgotten = () => times;

/** The same in this tab when another one signed out. */
onSignedOut(() => forgetChats());

export function forgetChats() {
  times++;
  // The memory first: an open chat must not write itself back.
  listeners.forEach((l) => l());
  try {
    sessionStorage.removeItem(SAMPLE_LINK_KEY);
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "");
    for (const key of keys)
      if (
        key === SIGNUP_CHAT_KEY ||
        key.startsWith(PRODUCT_CHAT_KEY) ||
        key.startsWith(PRODUCT_DRAFT_KEY)
      )
        localStorage.removeItem(key);
  } catch {
    // Private mode: nothing was kept.
  }
}
