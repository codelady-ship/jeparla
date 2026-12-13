import { createSavedList } from "@/lib/saved-list";

/**
 * The browser's cart ids (#359), apart from the sync code so the header count stays small.
 * The cart is a "want to buy" list: nothing is paid, ordered or reserved on Jeparla.
 */
export const MAX_CART = 100;
export const cart = createSavedList("jeparla-cart", MAX_CART);
