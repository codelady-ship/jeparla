import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signOut } from "@/lib/auth/actions";
import { currentPushSubscription, releaseForeignPush } from "./push-session";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";

/** A browser with push and, optionally, a subscription of this site. */
function browserWith(subscribed: boolean) {
  const unsubscribe = vi.fn(async () => true);
  const sub = subscribed ? { endpoint: ENDPOINT, unsubscribe } : null;
  vi.stubGlobal("PushManager", function PushManager() {});
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: vi.fn(async () => ({ pushManager: { getSubscription: async () => sub } })),
    },
  });
  return { unsubscribe };
}

function answer(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

describe("push and the session (#374)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => answer(204));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("finds no subscription without push support", async () => {
    expect(await currentPushSubscription()).toBeNull();
  });

  it("signing out removes this browser's subscription on the server and in the browser", async () => {
    const { unsubscribe } = browserWith(true);
    await signOut();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/logout",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ pushEndpoint: ENDPOINT }) }),
    );
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("signing out without a subscription sends no endpoint", async () => {
    browserWith(false);
    await signOut();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", { method: "POST" });
  });

  it("after sign-in, drops a subscription that belongs to another account", async () => {
    const { unsubscribe } = browserWith(true);
    fetchMock.mockResolvedValueOnce(answer(200, { subscribed: false }));
    await releaseForeignPush();
    expect(fetchMock.mock.calls[0][0]).toBe(
      `/api/push/subscriptions?endpoint=${encodeURIComponent(ENDPOINT)}`,
    );
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("drops it for an account without buyer push (403) too", async () => {
    const { unsubscribe } = browserWith(true);
    fetchMock.mockResolvedValueOnce(answer(403, {}));
    await releaseForeignPush();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("keeps the buyer's own subscription, and keeps it when the answer is unknown", async () => {
    const { unsubscribe } = browserWith(true);
    fetchMock.mockResolvedValueOnce(answer(200, { subscribed: true }));
    await releaseForeignPush();
    fetchMock.mockResolvedValueOnce(answer(503, {}));
    await releaseForeignPush();
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await releaseForeignPush();
    expect(unsubscribe).not.toHaveBeenCalled();
  });
});
