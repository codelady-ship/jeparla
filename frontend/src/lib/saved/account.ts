import { SIGNED_IN_COOKIE } from "@/lib/auth/session";
import { favorites, type SavedList } from "@/lib/saved-list";

/**
 * Favourites of a signed-in buyer are also kept in the account (#112, backend
 * /api/v1/favorites), so the saved price survives another device or a cleared browser.
 * The browser list stays the source for the UI; these calls mirror it. Guests (no
 * signed-in marker cookie) make no request at all.
 */
export function signedIn(): boolean {
  try {
    return document.cookie.split("; ").includes(`${SIGNED_IN_COOKIE}=1`);
  } catch {
    return false;
  }
}

/**
 * What this browser knows about the account's copy of a list (#547). An id in `known` was in the
 * account, so when the account no longer has it, it was removed on another device; an id that is
 * not `known` was added here (by a guest, or offline) and still has to reach the account.
 * `removed` are removals made here while signed in that the account has not confirmed.
 */
export type MirrorState = { known: number[]; removed: number[] };

export type Mirror = {
  read: () => MirrorState;
  write: (next: MirrorState) => void;
  /** Mirrors one add or remove into the account; a failed call is made up for by the next sync. */
  push: (id: number, on: boolean) => Promise<void>;
  /** At sign-in and sign-out: the next sync merges the whole browser list once, as a guest's. */
  forget: () => void;
};

export function createMirror(key: string, path: string, list: SavedList): Mirror {
  const read = (): MirrorState => {
    try {
      const v = JSON.parse(globalThis.localStorage?.getItem(key) ?? "{}") as Partial<MirrorState>;
      const ids = (x: unknown) => (Array.isArray(x) ? x.filter((n) => Number.isInteger(n)) : []);
      return { known: ids(v?.known), removed: ids(v?.removed) };
    } catch {
      return { known: [], removed: [] };
    }
  };
  const write = (next: MirrorState) => {
    try {
      if (next.known.length || next.removed.length)
        globalThis.localStorage?.setItem(key, JSON.stringify(next));
      else globalThis.localStorage?.removeItem(key);
    } catch {
      // Storage blocked: every sync is then a plain merge.
    }
  };
  const without = (ids: number[], id: number) => ids.filter((x) => x !== id);

  return {
    read,
    write,
    async push(id, on) {
      const online = signedIn();
      const s = read();
      const removed = without(s.removed, id);
      // A guest's removal stays in this browser: it never deletes from an account.
      write({ known: without(s.known, id), removed: online && !on ? [...removed, id] : removed });
      if (!online) return;
      try {
        const res = await fetch(`${path}/${id}`, {
          method: on ? "PUT" : "DELETE",
          keepalive: true,
        });
        // Refused for good (a seller's session has no account list): nothing to repeat.
        const refused = !on && (res.status === 403 || res.status === 404);
        if (!res.ok && !refused) return;
        const now = read();
        if (!on) write({ ...now, removed: without(now.removed, id) });
        else if (list.has(id)) write({ ...now, known: [...without(now.known, id), id] });
      } catch {
        // Offline: the next sync sends it.
      }
    },
    forget: () => write({ known: [], removed: [] }),
  };
}

export const favoritesMirror = createMirror(
  "jeparla-favorites-account",
  "/api/favorites",
  favorites,
);

export function pushFavorite(id: number, on: boolean): void {
  void favoritesMirror.push(id, on);
}
