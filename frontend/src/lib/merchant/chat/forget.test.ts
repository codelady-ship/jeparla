import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signOut } from "@/lib/auth/actions";
import { productDraft, type ProductDraft } from "@/lib/merchant/draft";
import { openChat } from "./session";
import { TEST_OPTIONS } from "./test-options";
import { localPhotos, upload } from "./uploads";

/** The buyer's lists are emptied at sign-out (#463), not removed: what says nothing about anybody. */
const EMPTY = ["[]", "{}", '{"known":[],"removed":[]}'];
const LISTS = /^jeparla-(favorites|favorite-prices|cart|recent)/;
const kept = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(
    (key) => !(LISTS.test(key) && EMPTY.includes(localStorage.getItem(key)!)),
  );

describe("sign-out", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("removes the chats of every store and nothing else", async () => {
    localStorage.setItem("jeparla-theme", "dark");
    localStorage.setItem("jeparla-signup-chat", "{}");
    openChat(1, "Ayzer", TEST_OPTIONS, []);
    openChat(2, "Leyla", TEST_OPTIONS, []);
    expect(kept()).toHaveLength(4);
    await signOut();
    expect(kept()).toEqual(["jeparla-theme"]);
  });

  it("removes the unfinished product forms, and an open one writes nothing back (#648)", async () => {
    const name = (n: string) => (d: ProductDraft) => ({ ...d, input: { ...d.input, name: n } });
    localStorage.setItem("jeparla-product-draft:new", "{}");
    const form = productDraft("new", undefined, 1);
    form.update(name("Üzük"));
    // Another store does not see it, nor a draft that does not say whose it is.
    expect(productDraft("new", undefined, 2).get().input.name).toBe("");
    expect(kept()).toEqual(["jeparla-product-draft:1:new"]);
    const seen = vi.fn();
    form.subscribe(seen);
    await signOut();
    expect(kept()).toEqual([]);
    expect(seen).toHaveBeenCalled();
    expect(form.get().input.name).toBe("");
    form.update(name("Gec gələn"));
    expect(kept()).toEqual([]);
    expect(productDraft("new", undefined, 1).get().input.name).toBe("");
  });

  it("tells the other tabs, and does the same when another tab signs out (#648)", async () => {
    // A stand-in: what a spy on localStorage itself sees differs between Node versions.
    const told: string[] = [];
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: (key: string) => told.push(key),
      removeItem: () => undefined,
    });
    await signOut();
    vi.unstubAllGlobals();
    expect(told.filter((key) => !LISTS.test(key))).toEqual(["jeparla-signed-out"]);
    openChat(1, "Ayzer", TEST_OPTIONS, []);
    productDraft("new", undefined, 1).update((d) => ({ ...d, done: [1] }));
    expect(kept()).toHaveLength(2);
    window.dispatchEvent(new StorageEvent("storage", { key: "jeparla-signed-out", newValue: "1" }));
    expect(kept()).toEqual([]);
  });

  it("a closed chat does not write itself back", () => {
    const chat = openChat(1, "Ayzer", TEST_OPTIONS, []);
    chat.close();
    localStorage.clear();
    chat.dispatch({ type: "send", text: "Qızıl üzük 585, 3,2 q, 450 azn", photos: [] });
    expect(kept()).toEqual([]);
  });

  it("a photo still waiting is not sent for whoever signs in next", async () => {
    // Three go at once; the fourth waits until one of them ends.
    const ends: ((r: Response) => void)[] = [];
    vi.mocked(fetch).mockImplementation((url) =>
      String(url).endsWith("/uploads")
        ? new Promise<Response>((end) => ends.push(end))
        : Promise.resolve(new Response(null)),
    );
    const revoke = vi.fn();
    URL.revokeObjectURL = revoke;
    const chat = openChat(1, "Ayzer", TEST_OPTIONS, []);
    const keys = ["a", "b", "c", "d"];
    for (const key of keys)
      localPhotos.set(key, { blob: new Blob(["x"]), url: `blob:${key}`, kind: "PHOTO" });
    chat.dispatch({ type: "send", text: "", photos: keys.map((key) => ({ key, fault: null })) });
    upload(chat, keys, () => {});
    expect(ends).toHaveLength(3);
    await signOut();
    ends.forEach((end) => end(Response.json({}, { status: 401 })));
    await new Promise((r) => setTimeout(r, 20));
    expect(ends).toHaveLength(3);
    expect(localPhotos.size).toBe(0);
    expect(revoke).toHaveBeenCalledTimes(4);
  });
});
