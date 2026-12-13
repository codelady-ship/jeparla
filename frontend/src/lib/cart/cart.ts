import { signedIn } from "@/lib/saved/account";
import { importBody, mergeAccount } from "@/lib/saved/account-sync";
import { createSavedList } from "@/lib/saved-list";
import type { SavedPrice } from "@/lib/saved-prices";
import type { Money } from "@/types/api";

/**
 * The cart (#359): a "want to buy" list, separate from favourites. Nothing is paid, ordered or
 * reserved on Jeparla; the buyer sends the list to each store on WhatsApp. Guests keep it in
 * this browser; for a signed-in buyer the account keeps it too (backend /api/v1/cart) and the
 * browser list is merged into it after sign-in, like favourites (#112).
 */
export const MAX_CART = 100;
export const cart = createSavedList("jeparla-cart", MAX_CART);

export const CART_PRICES_KEY = "jeparla-cart-prices";

/** One row of GET /api/v1/cart and POST /api/v1/cart/import. */
export type AccountCartItem = {
  product: { id: number };
  addedAt: string;
  savedPrice: Money | null;
};

export function readCartPrices(): Record<string, SavedPrice> {
  try {
    const raw = globalThis.localStorage?.getItem(CART_PRICES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, SavedPrice>) : {};
  } catch {
    return {};
  }
}

function writeCartPrices(next: Record<string, SavedPrice>) {
  try {
    globalThis.localStorage?.setItem(CART_PRICES_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the "since you added it" note is simply not shown later.
  }
}

/** Mirrors one add or remove into the account; guests make no request. */
function pushCart(id: number, on: boolean): void {
  if (!signedIn()) return;
  void fetch(`/api/cart/${id}`, { method: on ? "PUT" : "DELETE", keepalive: true }).catch(
    () => undefined,
  );
}

/**
 * Adds or removes a product and keeps the price of that moment, so the cart can say how it
 * changed since. "full" when the cart already holds MAX_CART products.
 */
export function toggleCart(id: number, price: Money, now = new Date()): boolean | "full" {
  const result = cart.toggle(id);
  if (result === "full") return "full";
  const prices = readCartPrices();
  if (result) prices[id] = { ...price, savedAt: now.toISOString() };
  else delete prices[id];
  writeCartPrices(prices);
  pushCart(id, result);
  return result;
}

export function removeFromCart(id: number): void {
  if (!cart.has(id)) return;
  cart.remove(id);
  const prices = readCartPrices();
  delete prices[id];
  writeCartPrices(prices);
  pushCart(id, false);
}

export function clearCart(): void {
  const ids = cart.get();
  cart.clear();
  writeCartPrices({});
  for (const id of ids) pushCart(id, false);
}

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
