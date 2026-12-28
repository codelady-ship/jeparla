import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIGNED_IN_COOKIE } from "@/lib/auth/session";

const AZN = { amount: "10.00", currency: "AZN" as const };
/** The account's lists, shared by the devices; it answers like /api/v1/favorites and /cart. */
const account = { favorites: new Map<number, string>(), cart: new Map<number, string>() };
let offline = false;
let imports: { path: string; productIds: number[] }[] = [];
let clock = 0;

const server = vi.fn(async (url: string, init: RequestInit) => {
  if (offline) throw new TypeError("offline");
  const [, , name, id] = url.split("/") as [string, string, "favorites" | "cart", string?];
  const list = account[name];
  const add = (n: number) => list.has(n) || list.set(n, new Date(++clock * 1000).toISOString());
  if (init.method === "PUT") add(Number(id));
  if (init.method === "DELETE") list.delete(Number(id));
  if (init.method !== "POST") return new Response(null, { status: 204 });
  const { productIds } = JSON.parse(String(init.body)) as { productIds: number[] };
  imports.push({ path: name, productIds });
  // Product 404 is hidden: the account never takes it.
  productIds.filter((n) => n !== 404).forEach(add);
  return Response.json(
    [...list]
      .reverse()
      .map(([n, at]) => ({ product: { id: n }, savedAt: at, addedAt: at, savedPrice: AZN })),
  );
});

/** Another browser: its own storage and freshly loaded code, the same account. */
async function device() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  const plugIn = () => vi.stubGlobal("localStorage", storage);
  plugIn();
  vi.resetModules();
  const [{ favorites }, { toggleFavorite }, sync, cartLib, cartSync, actions] = await Promise.all([
    import("@/lib/saved-list"),
    import("@/lib/saved-prices"),
    import("./account-sync"),
    import("@/lib/cart/cart"),
    import("@/lib/cart/sync"),
    import("@/lib/auth/actions"),
  ]);
  const settle = async <T>(work: () => T) => {
    plugIn();
    const result = await work();
    await new Promise((r) => setTimeout(r, 0));
    return result;
  };
  return {
    favorites: {
      list: favorites,
      toggle: (id: number) => settle(() => toggleFavorite(id, AZN)),
      open: () => settle(sync.syncFavorites),
      clear: () => settle(sync.clearFavorites),
    },
    cart: {
      list: cartLib.cart,
      toggle: (id: number) => settle(() => cartLib.toggleCart(id, AZN)),
      open: () => settle(cartSync.syncCart),
      clear: () => settle(cartLib.clearCart),
    },
    signOut: () =>
      settle(async () => {
        await actions.signOut();
        document.cookie = `${SIGNED_IN_COOKIE}=; max-age=0`;
      }),
  };
}

const signIn = () => void (document.cookie = `${SIGNED_IN_COOKIE}=1`);

beforeEach(() => {
  account.favorites.clear();
  account.cart.clear();
  imports = [];
  offline = false;
  vi.stubGlobal("fetch", server);
  signIn();
});
afterEach(() => {
  document.cookie = `${SIGNED_IN_COOKIE}=; max-age=0`;
  vi.unstubAllGlobals();
});

describe.each(["favorites", "cart"] as const)("%s on two devices (#547)", (name) => {
  it("an item removed on one stays removed when the other opens the page", async () => {
    const a = await device();
    const b = await device();
    await a[name].toggle(1);
    await a[name].toggle(2);
    await b[name].open();
    expect(b[name].list.get()).toEqual([1, 2]);

    await a[name].toggle(1);
    await b[name].open();
    expect(b[name].list.get()).toEqual([2]);
    expect([...account[name].keys()]).toEqual([2]);
    await a[name].open();
    expect(a[name].list.get()).toEqual([2]);
  });

  it("a guest's list moves into the account, items it cannot take stay here", async () => {
    const a = await device();
    await a[name].toggle(7);
    document.cookie = `${SIGNED_IN_COOKIE}=; max-age=0`;
    const b = await device();
    for (const id of [404, 5, 6]) await b[name].toggle(id);
    expect([...account[name].keys()]).toEqual([7]);

    signIn();
    await b[name].open();
    expect([...account[name].keys()].sort()).toEqual([5, 6, 7]);
    expect([...b[name].list.get()].sort()).toEqual([404, 5, 6, 7]);
  });

  it("changes made offline reach the account later", async () => {
    const a = await device();
    await a[name].toggle(1);
    await a[name].open();
    offline = true;
    await a[name].toggle(1);
    await a[name].toggle(2);
    await a[name].open();
    expect(a[name].list.get()).toEqual([2]);

    offline = false;
    await a[name].open();
    expect(a[name].list.get()).toEqual([2]);
    expect([...account[name].keys()]).toEqual([2]);
  });

  it("clearing the list left in a signed-out browser deletes nothing from the account", async () => {
    const a = await device();
    await a[name].toggle(1);
    await a.signOut();
    await a[name].clear();
    signIn();
    await a[name].open();
    expect([...account[name].keys()]).toEqual([1]);
    expect(a[name].list.get()).toEqual([1]);
  });

  it("sends a list longer than one import whole", async () => {
    document.cookie = `${SIGNED_IN_COOKIE}=; max-age=0`;
    const a = await device();
    const count = name === "cart" ? 100 : 130;
    a[name].list.replace(Array.from({ length: count }, (_, i) => i + 1));
    signIn();
    await a[name].open();
    expect(account[name].size).toBe(count);
    expect(a[name].list.get()).toHaveLength(count);
    expect(imports.every((x) => x.productIds.length <= 100)).toBe(true);
  });
});
