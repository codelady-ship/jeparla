/**
 * What the seller chats (#611) leave in this browser goes at sign-out, so the next person who uses it does not get it.
 * The photos and their values are private drafts on the server and come back with the next sign-in. Kept apart from the
 * chat itself: the account menu loads this and nothing more.
 */
export const PRODUCT_CHAT_KEY = "jeparla-product-chat:";
export const SIGNUP_CHAT_KEY = "jeparla-signup-chat";

let times = 0;
const listeners = new Set<() => void>();

/** Calls back at every sign-out: for what lives in memory (open chats, photos that wait for their upload). */
export function onForget(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Changes with every sign-out: a hidden page that keeps its state starts again. */
export const timesForgotten = () => times;

export function forgetChats() {
  times++;
  // The memory first: an open chat must not write itself back.
  listeners.forEach((l) => l());
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "");
    for (const key of keys)
      if (key === SIGNUP_CHAT_KEY || key.startsWith(PRODUCT_CHAT_KEY)) localStorage.removeItem(key);
  } catch {
    // Private mode: nothing was kept.
  }
}
