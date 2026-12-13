import { afterEach, describe, expect, it, vi } from "vitest";
import { SIGNED_IN_COOKIE } from "@/lib/auth/session";
import { priceChange } from "@/lib/saved-prices";
import { cart, clearCart, MAX_CART, readCartPrices, removeFromCart, toggleCart } from "./cart";
import { mergeCart, syncCart } from "./sync";

const AZN = (amount: string) => ({ amount, currency: "AZN" as const });

afterEach(() => {
  cart.clear();
  window.localStorage.clear();
  document.cookie = `${SIGNED_IN_COOKIE}=; max-age=0`;
  vi.unstubAllGlobals();
});

describe("toggleCart", () => {
  it("remembers the price of the moment it was added and forgets it when removed", () => {
    const now = new Date("2026-12-13T09:00:00Z");
    expect(toggleCart(5, AZN("100.00"), now)).toBe(true);
    expect(cart.has(5)).toBe(true);
    expect(readCartPrices()[5]).toEqual({
      amount: "100.00",
      currency: "AZN",
      savedAt: "2026-12-13T09:00:00.000Z",
    });
    expect(toggleCart(5, AZN("90.00"))).toBe(false);
    expect(readCartPrices()[5]).toBeUndefined();
  });

  it("keeps its own list, apart from favourites", () => {
    toggleCart(1, AZN("10.00"));
    expect(window.localStorage.getItem("jeparla-favorites")).toBeNull();
    expect(JSON.parse(window.localStorage.getItem("jeparla-cart") ?? "[]")).toEqual([1]);
  });

  it("refuses the item past the limit", () => {
    cart.replace(Array.from({ length: MAX_CART }, (_, i) => i + 1));
    expect(toggleCart(MAX_CART + 1, AZN("1.00"))).toBe("full");
    expect(cart.get()).toHaveLength(MAX_CART);
  });

  it("says how much cheaper an item got since it was added", () => {
    toggleCart(3, AZN("100.00"));
    expect(priceChange(readCartPrices()[3], AZN("95.00"))).toEqual({
      direction: "down",
      difference: "5.00",
    });
  });
});

describe("remove and clear", () => {
  it("drops the item and its price", () => {
    toggleCart(1, AZN("10.00"));
    toggleCart(2, AZN("20.00"));
    removeFromCart(1);
    expect(cart.get()).toEqual([2]);
    expect(Object.keys(readCartPrices())).toEqual(["2"]);
    clearCart();
    expect(cart.get()).toEqual([]);
    expect(readCartPrices()).toEqual({});
  });

  it("mirrors changes to the account only when signed in", () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    toggleCart(1, AZN("10.00"));
    expect(fetchMock).not.toHaveBeenCalled();
    document.cookie = `${SIGNED_IN_COOKIE}=1`;
    toggleCart(2, AZN("20.00"));
    removeFromCart(2);
    expect(fetchMock.mock.calls.map((c) => [c[0], c[1].method])).toEqual([
      ["/api/cart/2", "PUT"],
      ["/api/cart/2", "DELETE"],
    ]);
  });
});

describe("account merge", () => {
  it("takes the account list oldest first and its prices, keeping a browser-only price", () => {
    const merged = mergeCart(
      [
        { product: { id: 9 }, addedAt: "2026-12-02T00:00:00Z", savedPrice: null },
        { product: { id: 4 }, addedAt: "2026-12-01T00:00:00Z", savedPrice: AZN("100.00") },
      ],
      { 9: { ...AZN("50.00"), savedAt: "2026-11-30T00:00:00Z" } },
    );
    expect(merged.ids).toEqual([4, 9]);
    expect(merged.prices[4]).toEqual({ ...AZN("100.00"), savedAt: "2026-12-01T00:00:00Z" });
    expect(merged.prices[9]?.amount).toBe("50.00");
  });

  it("imports the browser cart after sign-in and takes the merged list back", async () => {
    document.cookie = `${SIGNED_IN_COOKIE}=1`;
    cart.replace([1]);
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json([
        { product: { id: 2 }, addedAt: "2026-12-03T00:00:00Z", savedPrice: AZN("20.00") },
        { product: { id: 1 }, addedAt: "2026-12-01T00:00:00Z", savedPrice: null },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    await syncCart();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/cart");
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({ productIds: [1], prices: [] });
    expect(cart.get()).toEqual([1, 2]);
  });

  it("leaves the browser list alone when the import fails", async () => {
    document.cookie = `${SIGNED_IN_COOKIE}=1`;
    cart.replace([1, 2]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    await syncCart();
    expect(cart.get()).toEqual([1, 2]);
  });
});
