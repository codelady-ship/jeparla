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

const leaving = new Set<() => { stores: number[]; sent: Promise<unknown> }>();

/** Open chats send what the server does not have yet before a sign-out. */
export const onLeave = (cb: () => { stores: number[]; sent: Promise<unknown> }) =>
  void leaving.add(cb);

/** A sign-out does not wait longer than this for the last messages. */
const LEAVE_MS = 2_500;

/** Before the session ends: the last messages go to the server, because the browser's copy is cleared (#632). */
export async function leaveChats(): Promise<void> {
  const open = [...leaving].map((cb) => cb());
  const stores = new Set(open.flatMap((o) => o.stores));
  let left = false;
  try {
    left = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "").some(
      (key) =>
        key.startsWith(PRODUCT_CHAT_KEY) && !stores.has(Number(key.slice(PRODUCT_CHAT_KEY.length))),
    );
  } catch {
    // Private mode: nothing was kept.
  }
  const work = Promise.allSettled([
    ...open.map((o) => o.sent),
    ...(left ? [import("./leave").then((m) => m.sendLeft(stores))] : []),
  ]);
  await Promise.race([work, new Promise((done) => setTimeout(done, LEAVE_MS))]);
}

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
