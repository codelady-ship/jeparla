/**
 * Sign-out in every open tab (#648). A tab hears of a change of localStorage made by another one, never of its own.
 */
const KEY = "jeparla-signed-out";

export function tellSignedOut() {
  try {
    localStorage.setItem(KEY, String(Date.now()));
    localStorage.removeItem(KEY);
  } catch {
    // Private mode: the other tabs keep what they show until they are used.
  }
}

/** Calls back when another tab signed out. */
export function onSignedOut(cb: () => void) {
  globalThis.addEventListener?.("storage", (e) => {
    if ((e as StorageEvent).key === KEY && (e as StorageEvent).newValue) cb();
  });
}
