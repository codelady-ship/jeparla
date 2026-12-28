import { createMirror } from "@/lib/saved/account";
import type { SavedPrice } from "@/lib/saved-prices";
import type { Money } from "@/types/api";
import { cart } from "./list";

export { cart, MAX_CART } from "./list";

/**
 * The cart (#359): a "want to buy" list, separate from favourites. Nothing is paid, ordered or
 * reserved on Jeparla; the buyer sends the list to each store on WhatsApp. Guests keep it in
 * this browser; for a signed-in buyer the account keeps it too (backend /api/v1/cart) and the
 * browser list is merged into it after sign-in, like favourites (#112).
 */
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

export function writeCartPrices(next: Record<string, SavedPrice>) {
  try {
    globalThis.localStorage?.setItem(CART_PRICES_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the "since you added it" note is simply not shown later.
  }
}

export const cartMirror = createMirror("jeparla-cart-account", "/api/cart", cart);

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
  void cartMirror.push(id, result);
  return result;
}

export function removeFromCart(id: number): void {
  if (!cart.has(id)) return;
  cart.remove(id);
  const prices = readCartPrices();
  delete prices[id];
  writeCartPrices(prices);
  void cartMirror.push(id, false);
}

/** Products no longer on sale leave this browser only: an account shows them again if they return. */
export function dropFromCart(ids: readonly number[]): void {
  cart.remove(...ids);
  const prices = readCartPrices();
  for (const id of ids) delete prices[id];
  writeCartPrices(prices);
}

export function clearCart(): void {
  const ids = cart.get();
  cart.clear();
  writeCartPrices({});
  for (const id of ids) void cartMirror.push(id, false);
}
