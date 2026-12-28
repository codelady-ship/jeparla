import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signOut } from "@/lib/auth/actions";
import { openChat } from "./session";
import { TEST_OPTIONS } from "./test-options";
import { localPhotos, upload } from "./uploads";

const kept = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));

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
