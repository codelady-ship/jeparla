"use client";

import type { Session } from "./session";
import { setSession } from "./client";
import { cartMirror } from "@/lib/cart/cart";
import { syncCart } from "@/lib/cart/sync";
import { favoritesMirror } from "@/lib/saved/account";
import { syncFavorites } from "@/lib/saved/account-sync";
import { currentPushSubscription, releaseForeignPush } from "@/lib/pwa/push-session";

// Kept apart from the session hook so pages only ship this with the forms and
// the signed-in menu, not in every header.

/**
 * Signs out. This browser's push subscription goes too (#374): the server removes the
 * account's row for it and the browser drops the subscription, so nobody else using this
 * browser sees the account's notices.
 */
export async function signOut() {
  const push = await currentPushSubscription();
  await fetch("/api/auth/logout", {
    method: "POST",
    ...(push && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pushEndpoint: push.endpoint }),
    }),
  }).catch(() => undefined);
  await push?.unsubscribe().catch(() => false);
  forgetAccountLists();
  setSession(null);
}

/**
 * What this browser knew about the last account's lists does not hold for the next sign-in: its
 * whole list is merged once, like a guest's, and nothing is deleted from the account (#547).
 */
function forgetAccountLists() {
  favoritesMirror.forget();
  cartMirror.forget();
}

export type AuthResult =
  | { ok: true; session: Session; productId?: number; photosSaved?: number }
  | { ok: false; errors: Record<string, string> };

/** Posts a form to an auth route. The password is only in the request body. */
export async function postAuth(path: string, body: unknown): Promise<AuthResult> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    session?: Session;
    productId?: number;
    photosSaved?: number;
    errors?: Record<string, string>;
  };
  if (res.ok && data.session) {
    setSession(data.session);
    // Push left in this browser by another account stops here (#374).
    void releaseForeignPush();
    // A buyer's favourites and cart, with their saved prices, move into the account (#112, #359).
    forgetAccountLists();
    if (data.session.role === "USER") {
      void syncFavorites();
      void syncCart();
    }
    return {
      ok: true,
      session: data.session,
      productId: data.productId,
      photosSaved: data.photosSaved,
    };
  }
  return {
    ok: false,
    errors: data.errors ?? { form: res.status === 503 ? "unavailable" : "server" },
  };
}
