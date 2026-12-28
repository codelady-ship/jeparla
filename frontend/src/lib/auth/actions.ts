"use client";

import type { Session } from "./session";
import type { ApplyResult } from "@/lib/seller/apply";
import { setSession } from "./client";
import { cartMirror } from "@/lib/cart/cart";
import { tellSignedOut } from "./tabs";
import { syncCart } from "@/lib/cart/sync";
import { favoritesMirror } from "@/lib/saved/account";
import { syncFavorites } from "@/lib/saved/account-sync";
import { forgetChats, leaveChats } from "@/lib/merchant/chat/forget";
import { sellerDraft } from "@/lib/seller/draft";
import { currentPushSubscription, releaseForeignPush } from "@/lib/pwa/push-session";

// Kept apart from the session hook so pages only ship this with the forms and
// the signed-in menu, not in every header.

/**
 * Signs out. This browser's push subscription goes too (#374): the server removes the
 * account's row for it and the browser drops the subscription, so nobody else using this
 * browser sees the account's notices. The seller form's draft holds a phone, VOEN and address, so it
 * goes as well, and so do the seller chats (#611) after their last messages reached the server (#632), and the
 * unfinished product forms (#648), in every open tab.
 */
export async function signOut() {
  const [push] = await Promise.all([currentPushSubscription(), leaveChats()]);
  await fetch("/api/auth/logout", {
    method: "POST",
    ...(push && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pushEndpoint: push.endpoint }),
    }),
  }).catch(() => undefined);
  await push?.unsubscribe().catch(() => false);
  forgetAccountLists();
  sellerDraft.clear();
  forgetChats();
  tellSignedOut();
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
  | { ok: true; session: Session; application?: ApplyResult }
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
    errors?: Record<string, string>;
  } & Partial<ApplyResult>;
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
      // Seller sign-up only: what was kept besides the account (#533).
      ...(typeof data.storeSaved === "boolean" && { application: data as ApplyResult }),
    };
  }
  return {
    ok: false,
    errors: data.errors ?? { form: res.status === 503 ? "unavailable" : "server" },
  };
}
