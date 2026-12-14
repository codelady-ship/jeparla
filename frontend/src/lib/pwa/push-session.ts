/**
 * Browser push and the session (#374). A push subscription belongs to a browser, the
 * notices in it to one account: on a shared browser the notices of whoever signed out
 * must stop, and nobody signing in must get the previous account's notices.
 */

const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;

/** This browser's push subscription, or null. Never registers a service worker. */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    return (await reg?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

/**
 * After signing in: a subscription this browser still has from another account is
 * dropped in the browser, so its endpoint stops working and the server removes the old
 * account's row at the next push (404/410). The buyer can turn push on again for
 * themselves on the account page.
 */
export async function releaseForeignPush(): Promise<void> {
  const sub = await currentPushSubscription();
  if (!sub) return;
  const res = await fetch(`/api/push/subscriptions?endpoint=${encodeURIComponent(sub.endpoint)}`, {
    cache: "no-store",
  }).catch(() => null);
  if (!res) return;
  let mine = false;
  if (res.ok) {
    const data = (await res.json().catch(() => ({}))) as { subscribed?: unknown };
    mine = data.subscribed === true;
  } else if (res.status !== 403) {
    // Unknown (offline, server error): keep it rather than drop the buyer's own push.
    return;
  }
  if (!mine) await sub.unsubscribe().catch(() => false);
}
