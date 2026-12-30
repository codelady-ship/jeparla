import { favorites, type SavedList } from "@/lib/saved-list";
import { readSavedPrices, writeSavedPrices, type SavedPrice } from "@/lib/saved-prices";
import type { Money } from "@/types/api";
import { favoritesMirror, pushFavorite, signedIn, type Mirror } from "./account";

/** One row of GET/POST /api/v1/favorites (FavoriteDto). */
export type AccountFavorite = {
  product: { id: number };
  savedAt: string;
  savedPrice: Money | null;
};

/** The import body: ids oldest first plus the price each one had when it was saved here. */
export function importBody(ids: readonly number[], prices: Record<string, SavedPrice>) {
  return {
    productIds: ids.slice(-100),
    prices: ids.slice(-100).flatMap((id) => {
      const p = prices[id];
      return p && /^\d{1,10}(\.\d{1,2})?$/.test(p.amount) && /^[A-Z]{3}$/.test(p.currency)
        ? [{ productId: id, amount: p.amount, currency: p.currency, savedAt: p.savedAt }]
        : [];
    }),
  };
}

/**
 * Merges the account list (newest first) into the browser: the account decides which
 * products are saved and, where it has one, the saved price; a price only this browser
 * knows is kept.
 */
export function mergeAccount(
  rows: readonly AccountFavorite[],
  local: Record<string, SavedPrice>,
): { ids: number[]; prices: Record<string, SavedPrice> } {
  const ids = [...rows].reverse().map((r) => r.product.id);
  const prices: Record<string, SavedPrice> = {};
  for (const r of rows) {
    const id = r.product.id;
    if (r.savedPrice) prices[id] = { ...r.savedPrice, savedAt: r.savedAt };
    else if (local[id]) prices[id] = local[id];
  }
  return { ids, prices };
}

let session = new AbortController();

/** At sign-in and sign-out: a sync still on its way belongs to the last account, so its answer is not used. */
export function stopSyncs(): void {
  session.abort();
  session = new AbortController();
}

/** One sync of a list at a time; one that was stopped does not hold up the next account's. */
export function oneAtATime(sync: () => Promise<void>): () => Promise<void> {
  let running: { done: Promise<void>; signal: AbortSignal } | null = null;
  return () => {
    if (!signedIn()) return Promise.resolve();
    if (running && !running.signal.aborted) return running.done;
    const mine = { done: sync(), signal: session.signal };
    running = mine;
    return mine.done.finally(() => {
      if (running === mine) running = null;
    });
  };
}

/** The import endpoint takes at most this many ids per call. */
const CHUNK = 100;

/**
 * Brings one browser list and its copy in the account together (#547). Only what the account has
 * not seen yet is sent (a guest's items after sign-in, or changes made offline); then the
 * account decides, so an item removed on another device goes away here instead of coming back
 * from here. Any error leaves the browser list as it is, for the next try.
 */
export async function syncList({
  path,
  list,
  mirror,
  readPrices,
  writePrices,
  toRows,
}: {
  path: string;
  list: SavedList;
  mirror: Mirror;
  readPrices: () => Record<string, SavedPrice>;
  writePrices: (next: Record<string, SavedPrice>) => void;
  /** The account's answer, newest first; null when it holds no list. */
  toRows: (answer: unknown) => AccountFavorite[] | null;
}): Promise<void> {
  const { signal } = session;
  try {
    // Removals the account has not confirmed go first, or it would hand the items back.
    await Promise.all(mirror.read().removed.map((id) => mirror.push(id, false)));

    const before = list.get();
    const { known } = mirror.read();
    const unsent = before.filter((id) => !known.includes(id));
    let rows: AccountFavorite[] | null = null;
    // At least one call: with nothing to send it answers with the account's list.
    for (let i = 0; i === 0 || i < unsent.length; i += CHUNK) {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(importBody(unsent.slice(i, i + CHUNK), readPrices())),
        signal,
      });
      if (!res.ok) return;
      rows = toRows(await res.json());
      if (!rows) return;
    }

    // Signed out meanwhile: this browser has let go of the lists (#463), also when somebody else is signed in now.
    if (signal.aborted || !signedIn()) return;

    // The buyer may have changed the list while the calls ran: those changes stay.
    const now = list.get();
    const state = mirror.read();
    const local = readPrices();
    const account = mergeAccount(rows ?? [], local);
    const removedHere = (id: number) =>
      state.removed.includes(id) || (before.includes(id) && !now.includes(id));
    const fromAccount = account.ids.filter((id) => !removedHere(id));
    const addedHere = now.filter((id) => !before.includes(id) && !fromAccount.includes(id));
    // Sent but not taken (the account is full, or the product is hidden): not lost here.
    const notTaken = unsent.filter((id) => now.includes(id) && !fromAccount.includes(id));

    const ids = [...notTaken, ...fromAccount, ...addedHere];
    const prices: Record<string, SavedPrice> = {};
    for (const id of ids) {
      const price = account.prices[id] ?? local[id];
      if (price) prices[id] = price;
    }
    writePrices(prices);
    list.replace(ids);
    mirror.write({
      known: [...fromAccount, ...addedHere.filter((id) => state.known.includes(id))],
      removed: state.removed,
    });
  } catch {
    // Offline or signed out meanwhile: try again next time.
  }
}

/**
 * Syncs the favourites with their saved prices (the backend keeps the first saved price).
 * Called after sign-in and when a signed-in buyer opens /favorites.
 */
export const syncFavorites = oneAtATime(() =>
  syncList({
    path: "/api/favorites",
    list: favorites,
    mirror: favoritesMirror,
    readPrices: readSavedPrices,
    writePrices: writeSavedPrices,
    toRows: (answer) => (Array.isArray(answer) ? (answer as AccountFavorite[]) : null),
  }),
);

/** Products no longer on sale leave this browser only: an account shows them again if they return. */
export function dropFavorites(ids: readonly number[]): void {
  favorites.remove(...ids);
  const prices = readSavedPrices();
  for (const id of ids) delete prices[id];
  writeSavedPrices(prices);
}

/** "Clear all" on /favorites: empties this browser's list and, when signed in, the account's. */
export function clearFavorites(): void {
  const ids = favorites.get();
  favorites.clear();
  writeSavedPrices({});
  for (const id of ids) pushFavorite(id, false);
}
