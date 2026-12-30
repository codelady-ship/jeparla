import { mergeAccount, oneAtATime, syncList } from "@/lib/saved/account-sync";
import type { SavedPrice } from "@/lib/saved-prices";
import { cartMirror, readCartPrices, writeCartPrices, type AccountCartItem } from "./cart";
import { cart } from "./list";

/*
 * Cart import after sign-in (#359), apart from the add button's code so the product page
 * does not load it.
 */

/** A cart row in the shape the favourites merge understands. */
const toFavoriteRow = (r: AccountCartItem) => ({
  product: r.product,
  savedAt: r.addedAt,
  savedPrice: r.savedPrice,
});

export function mergeCart(rows: readonly AccountCartItem[], local: Record<string, SavedPrice>) {
  return mergeAccount(rows.map(toFavoriteRow), local);
}

/**
 * Syncs the cart with the prices of the moment each item was added (the backend keeps the first
 * price). Called after sign-in and when a signed-in buyer opens /cart; see syncList.
 */
export const syncCart = oneAtATime(() =>
  syncList({
    path: "/api/cart",
    list: cart,
    mirror: cartMirror,
    readPrices: readCartPrices,
    writePrices: writeCartPrices,
    toRows: (answer) =>
      Array.isArray(answer) ? (answer as AccountCartItem[]).map(toFavoriteRow) : null,
  }),
);
