import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dropGone, openChat } from "./session";
import { TEST_OPTIONS } from "./test-options";
import { act, localPhotos, upload } from "./uploads";

beforeEach(() => {
  localStorage.clear();
  localPhotos.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/uploads"))
        return Response.json({ key: "k", url: "/put", method: "PUT", headers: {} });
      return url.endsWith("/drafts") ? Response.json({ id: 7 }) : new Response(null);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

/** A finished piece, then a photo for it whose text names another one. */
function asked() {
  const chat = openChat(1, "Ayzer", TEST_OPTIONS, []);
  const text = "Qızıl sırğa 585, 3,2 q, 450 azn";
  act(chat, { type: "send", text, photos: [{ key: "a", fault: null }] });
  act(chat, { type: "uploaded", key: "a", draftId: 1 });
  act(chat, { type: "morePhotos", item: chat.get().items[0].id });
  const other = "Qızıl üzük 750, 5 q, 900 azn";
  act(chat, { type: "send", text: other, photos: [{ key: "b", fault: null }] });
  expect(chat.get().question).toMatchObject({ kind: "conflict", photos: ["b"] });
  return chat;
}
const send = (chat: ReturnType<typeof asked>, key: string) => {
  localPhotos.set(key, { blob: new Blob(["x"]), url: `blob:${key}`, kind: "PHOTO" });
  upload(chat, [key], () => {});
};

it("a photo that waits for the answer is uploaded meanwhile", async () => {
  const chat = asked();
  send(chat, "b");
  await vi.waitFor(() => expect(chat.get().photos.b).toMatchObject({ upload: "sent", draftId: 7 }));
  act(chat, { type: "pick", value: "new", label: "Yeni" });
  expect(chat.get().items.map((i) => i.photos)).toEqual([["a"], ["b"]]);
  expect(chat.get().photos.b.upload).toBe("sent");
});

it("a photo taken again during the question replaces the first", async () => {
  const chat = asked();
  act(chat, { type: "retake", key: "b", photo: { key: "c", fault: null } });
  expect(chat.get().question).toMatchObject({ kind: "conflict", photos: ["c"] });
  send(chat, "c");
  await vi.waitFor(() => expect(chat.get().photos.c.upload).toBe("sent"));
  act(chat, { type: "pick", value: "new", label: "Yeni" });
  expect(chat.get().items[1].photos).toEqual(["c"]);
});

it("deletes the draft without a photo once its piece is sent or taken out (#646)", () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  const draft = (draftId: number) => ({
    key: `d${draftId}`,
    draftId,
    text: "Kulonlu sep\nQızıl 585\nQiymət: 185 AZN",
    name: "Kulonlu sep",
    noPhoto: true,
  });
  const chat = openChat(46, "Test", TEST_OPTIONS, [draft(11), draft(12)]);
  const [first, second] = chat.get().items;
  act(chat, { type: "saved", item: first.id, productId: 5 });
  act(chat, { type: "remove", item: second.id });
  act(chat, { type: "pick", value: "yes", label: "Bəli" });
  expect(chat.get().items).toHaveLength(1);
  const deleted = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([url]) => url);
  expect(deleted).toEqual(["/api/merchant/drafts/11", "/api/merchant/drafts/12"]);
  // Used up on another device meanwhile: the piece leaves the chat there too.
  const left = openChat(47, "Test", TEST_OPTIONS, [draft(13), draft(14)]).get();
  expect(dropGone(left, [draft(14)]).items.map((i) => i.noteId)).toEqual([14]);
});
