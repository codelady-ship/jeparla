import { signedIn } from "@/lib/saved/account";
import { importBody, mergeAccount } from "@/lib/saved/account-sync";
import type { SavedPrice } from "@/lib/saved-prices";
import { readCartPrices, writeCartPrices, type AccountCartItem } from "./cart";
import { cart } from "./list";

/*
 * Cart import after sign-in (#359), apart from the add button's code so the product page
 * does not load it.
 */

/** The account rows in the shape the favourites merge understands. */
export function mergeCart(rows: readonly AccountCartItem[], local: Record<string, SavedPrice>) {
  return mergeAccount(
    rows.map((r) => ({ product: r.product, savedAt: r.addedAt, savedPrice: r.savedPrice })),
    local,
  );
}

let running: Promise<void> | null = null;

/**
 * Sends this browser's cart with the prices of the moment each item was added to the account
 * (the backend merges and keeps the first price), then takes the merged list back. Called
 * after sign-in and when a signed-in buyer opens /cart. Errors leave the browser list as is.
 */
export function syncCart(): Promise<void> {
  if (!signedIn()) return Promise.resolve();
  running ??= (async () => {
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(importBody(cart.get(), readCartPrices())),
      });
      if (!res.ok) return;
      const rows = (await res.json()) as AccountCartItem[];
      if (!Array.isArray(rows)) return;
      const merged = mergeCart(rows, readCartPrices());
      writeCartPrices(merged.prices);
      cart.replace(merged.ids);
    } catch {
      // Offline or signed out meanwhile: try again next time.
    } finally {
      running = null;
    }
  })();
  return running;
}
