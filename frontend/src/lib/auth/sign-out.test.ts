import { beforeEach, expect, it, vi } from "vitest";
import { cart, readCartPrices, toggleCart } from "@/lib/cart/cart";
import { readRecent as readViewed, recordView } from "@/lib/recently-viewed";
import { favorites } from "@/lib/saved-list";
import { readSavedPrices, toggleFavorite } from "@/lib/saved-prices";
import { addRecent, readRecent as readSearches } from "@/lib/search/recent";
import { postAuth, signOut } from "./actions";
import { SIGNED_IN_COOKIE } from "./session";

const price = { amount: "100.00", currency: "AZN" as const };
const session = { role: "USER", name: "Test" };

/** The account of whoever is signed in, as the API keeps it. */
let account: { favorites: number[]; cart: number[] };
let hangs = false;

function api(path: string, init?: RequestInit) {
  if (path === "/api/auth/logout") {
    document.cookie = `${SIGNED_IN_COOKIE}=; max-age=0`;
    return Promise.resolve(new Response(null, { status: 204 }));
  }
  if (path === "/api/auth/login") {
    document.cookie = `${SIGNED_IN_COOKIE}=1`;
    return Promise.resolve(Response.json({ session }));
  }
  const kind = /^\/api\/(favorites|cart)$/.exec(path)?.[1] as keyof typeof account | undefined;
  // One item added or removed: the account cannot be reached, only the sync gets through.
  if (!kind) return Promise.resolve(new Response(null, { status: 503 }));
  if (hangs) return new Promise<Response>(() => undefined);
  const { productIds } = JSON.parse(String(init?.body)) as { productIds: number[] };
  account[kind] = [...new Set([...account[kind], ...productIds])];
  const at = kind === "cart" ? "addedAt" : "savedAt";
  return Promise.resolve(
    Response.json(
      account[kind].map((id) => ({
        product: { id },
        [at]: "2026-12-01T00:00:00Z",
        savedPrice: null,
      })),
    ),
  );
}

beforeEach(() => {
  account = { favorites: [], cart: [] };
  hangs = false;
  favorites.clear();
  cart.clear();
  localStorage.clear();
  document.cookie = `${SIGNED_IN_COOKIE}=; max-age=0`;
  vi.stubGlobal("fetch", vi.fn(api));
});

const settled = () => new Promise((done) => setTimeout(done, 20));

function look() {
  toggleFavorite(1, price);
  toggleCart(2, price);
  recordView(3);
  addRecent("ring");
}

const browser = () => [
  favorites.get(),
  cart.get(),
  readViewed(),
  readSearches(),
  readSavedPrices(),
  readCartPrices(),
];

it("a guest's lists still go to the account that signs in", async () => {
  look();
  await postAuth("/api/auth/login", {});
  await settled();
  expect(account).toEqual({ favorites: [1], cart: [2] });
  expect(favorites.get()).toEqual([1]);
});

it("nothing of the last account stays in the browser or reaches the next one", async () => {
  await postAuth("/api/auth/login", {});
  await settled();
  look();
  await signOut();
  expect(browser()).toEqual([[], [], [], [], {}, {}]);
  // Also what had not reached the account yet.
  expect(account).toEqual({ favorites: [1], cart: [2] });
  const first = account;

  account = { favorites: [9], cart: [] };
  await postAuth("/api/auth/login", {});
  await settled();
  expect(account).toEqual({ favorites: [9], cart: [] });
  expect(favorites.get()).toEqual([9]);

  await signOut();
  account = first;
  await postAuth("/api/auth/login", {});
  await settled();
  expect([favorites.get(), cart.get()]).toEqual([[1], [2]]);
});

it("signs out and clears the lists although the account does not answer", async () => {
  await postAuth("/api/auth/login", {});
  await settled();
  look();
  hangs = true;
  vi.useFakeTimers();
  const out = signOut();
  await vi.advanceTimersByTimeAsync(3100);
  await out;
  vi.useRealTimers();
  expect(browser()).toEqual([[], [], [], [], {}, {}]);
});

it("a late answer about the last account's lists does not reach the next one", async () => {
  await postAuth("/api/auth/login", {});
  await settled();
  // The first account has items of another device; the answer that names them is slow.
  const late: (() => void)[] = [];
  vi.mocked(fetch).mockImplementation((path, init) => {
    const answer = api(String(path), init);
    return /^\/api\/(favorites|cart)$/.test(String(path))
      ? new Promise((done) => late.push(() => done(answer)))
      : answer;
  });
  account = { favorites: [5], cart: [6] };
  vi.useFakeTimers();
  const out = signOut();
  await vi.advanceTimersByTimeAsync(3100);
  await out;
  vi.useRealTimers();

  vi.mocked(fetch).mockImplementation((path, init) => api(String(path), init));
  account = { favorites: [9], cart: [] };
  await postAuth("/api/auth/login", {});
  await settled();
  late.forEach((answer) => answer());
  await settled();
  expect([favorites.get(), cart.get()]).toEqual([[9], []]);
  expect(account).toEqual({ favorites: [9], cart: [] });
});
