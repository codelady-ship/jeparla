import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetChats, leaveChats } from "./forget";
import type { KeptMessage } from "./log";
import { emptyChat, step, type ChatState } from "./machine";
import type { RemoteChat, SyncBody } from "./remote";
import { openChat, type ChatSession } from "./session";
import { forServer, loadChat, saveChat } from "./store";
import { TEST_OPTIONS as options } from "./test-options";

/** 10:00 in Baku. */
const MONDAY = new Date("2026-12-07T06:00:00Z");
/** 00:30 on Tuesday in Baku, still Monday in UTC. */
const TUESDAY = new Date("2026-12-07T20:30:00Z");
const WEDNESDAY = new Date("2026-12-09T06:00:00Z");
const KEY = "jeparla-product-chat:1";

/** The server of one store: messages once by id, a state with a version. */
class Server {
  version = 0;
  state: ChatState | null = null;
  stop: SyncBody["stop"] = null;
  device = "";
  messages: (KeptMessage & { seq: number })[] = [];
  requests: SyncBody[] = [];
  down = false;

  sorted = () => [...this.messages].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  /** GET /merchant/chat, with the last day on which the seller wrote. */
  open(): RemoteChat {
    const day = (at: string) => new Date(Date.parse(at) + 4 * 3_600_000).toISOString().slice(0, 10);
    const all = this.sorted();
    const last = all.findLast((m) => m.from === "SELLER")?.at ?? all.at(-1)?.at;
    const messages = last ? all.filter((m) => day(m.at) >= day(last)) : [];
    return structuredClone({
      version: this.version,
      state: this.state,
      messages,
      hasOlder: messages.length < all.length,
    });
  }
  fetch = async (path: string, init?: RequestInit) => {
    if (this.down) throw new TypeError("offline");
    if (path === "/api/merchant/chat") return Response.json(this.open());
    if (path.startsWith("/api/merchant/chat/messages")) {
      const all = this.sorted();
      const before = all.findIndex((m) => m.seq === Number(path.split("before=")[1]));
      return Response.json({ messages: all.slice(0, before), hasOlder: false });
    }
    const body = JSON.parse(String(init?.body)) as SyncBody;
    this.requests.push(body);
    for (const m of body.messages)
      if (!this.messages.some((k) => k.id === m.id))
        this.messages.push({ ...m, seq: this.messages.length + 1 });
    if (!body.state) return Response.json({ version: this.version, stored: true });
    if (body.baseVersion !== this.version && body.device !== this.device)
      return Response.json({ version: this.version, stored: false });
    Object.assign(this, { state: body.state, stop: body.stop, device: body.device });
    return Response.json({ version: ++this.version, stored: true });
  };
}

let server: Server;
beforeEach(() => {
  vi.useFakeTimers({ now: MONDAY });
  localStorage.clear();
  server = new Server();
  vi.stubGlobal("fetch", vi.fn(server.fetch));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = (remote: RemoteChat | null = server.open()) =>
  openChat(1, "Test", options, null, remote);
const say = (c: ChatSession, text: string) => c.dispatch({ type: "send", text, photos: [] });
const texts = (c: ChatSession) =>
  c.get().messages.flatMap((m) => (m.from === "me" ? (m.text ?? "") : []));
const resumeOf = (c: ChatSession) => {
  const m = c.get().messages.findLast((x) => "resume" in x);
  return m && "resume" in m ? m.resume : null;
};

describe("the chat on the server (#632)", () => {
  it("comes back after a sign-out, with the last day only and where it stopped", async () => {
    const first = open();
    expect(resumeOf(first), "a first visit has nothing to go back to").toBeNull();
    say(first, "Qızıl zəncir 585, 3,2 q");
    await first.flush();
    expect(server.messages.length).toBe(first.get().messages.length);
    expect(server.stop).toMatchObject({ sent: 0, question: { say: "ask.photo" } });

    vi.setSystemTime(TUESDAY);
    say(first, "450 azn");
    await first.flush();
    first.close();
    localStorage.clear();

    vi.setSystemTime(WEDNESDAY);
    const again = open();
    expect(texts(again)).toEqual(["450 azn"]);
    expect(again.get().items[0].values).toMatchObject({ weight: "3.2", price: "450" });
    expect(resumeOf(again)).toMatchObject({
      sent: 0,
      open: [{ name: again.get().items[0].values.name, missing: ["photo"] }],
      question: { say: "ask.photo" },
    });
    expect("resume" in again.get().messages.at(-1)!).toBe(true);

    expect(again.older().more).toBe(true);
    await again.loadOlder();
    expect(again.older().messages.map((m) => m.content)).toContainEqual({
      text: "Qızıl zəncir 585, 3,2 q",
    });
    expect(again.older().more).toBe(false);
  });

  it("the summary is not repeated by a reload, and says so when nothing is unfinished", async () => {
    const c = open();
    say(c, "salam");
    await c.flush();
    c.close();
    vi.setSystemTime(TUESDAY);
    const next = open();
    expect(resumeOf(next)).toMatchObject({ sent: 0, open: [], question: null });
    await next.flush();
    next.close();
    const count = (s: ChatSession) => s.get().messages.filter((m) => "resume" in m).length;
    const third = open();
    expect(count(third)).toBe(1);
    expect(third.get().messages.length).toBe(next.get().messages.length);
  });

  it("a chat kept in the browser only moves to the server at the first open", async () => {
    const env = { options, now: () => new Date().toISOString(), newId: () => crypto.randomUUID() };
    let old = step(emptyChat(), { type: "start", name: "Test" }, env);
    old = step(old, { type: "send", text: "Gümüş üzük 925, tel 050 123 45 67", photos: [] }, env);
    saveChat(1, old);
    const c = open();
    expect(texts(c)).toHaveLength(1);
    await c.flush();
    for (const m of old.messages) expect(server.messages.map((k) => k.id)).toContain(m.id);
    expect(JSON.stringify(server)).not.toContain("123 45 67");
    expect(server.state?.items).toHaveLength(1);
  });

  it("what was written without a connection is sent later, once", async () => {
    const c = open();
    await c.flush();
    server.down = true;
    say(c, "Qızıl üzük 585");
    expect(await c.flush()).toBe(false);
    expect(loadChat(1)?.sync?.outbox.length).toBeGreaterThan(0);
    server.down = false;
    await vi.advanceTimersByTimeAsync(6_000);
    expect(loadChat(1)?.sync?.outbox).toEqual([]);
    expect(server.messages.filter((m) => "text" in m.content)).toHaveLength(1);
  });

  it("two devices: nothing written on either of them is lost", async () => {
    const phone = open();
    say(phone, "Qızıl zəncir 585, 3,2 q, 450 azn");
    await phone.flush();
    const saved = localStorage.getItem(KEY)!;
    localStorage.clear();
    const laptop = open();
    laptop.dispatch({ type: "pick", value: "later", label: "Sonra" });
    say(laptop, "Gümüş sırğa 925, 5 q, 100 azn");
    laptop.dispatch({ type: "pick", value: "new", label: "Yeni məhsuldur" });
    await laptop.flush();

    localStorage.setItem(KEY, saved);
    say(phone, "yox, qiymət 480");
    await phone.flush();
    expect(phone.get().items.map((i) => i.values.price)).toEqual(["480", "100"]);
    expect(texts(phone)).toContain("Gümüş sırğa 925, 5 q, 100 azn");
    expect(phone.get().messages.some((m) => "say" in m && m.say === "otherDevice")).toBe(true);
    expect(server.state?.items).toHaveLength(2);
    const ids = server.messages.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("without the server the chat works from this browser and is merged later", async () => {
    server.down = true;
    const c = open(null);
    say(c, "Qızıl üzük 585");
    expect(c.get().items).toHaveLength(1);
    server.down = false;
    await vi.advanceTimersByTimeAsync(6_000);
    expect(server.state?.items).toHaveLength(1);
  });

  it("a page that closes sends the last message although another request is on its way", async () => {
    const c = open();
    const slow = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", slow);
    void c.flush();
    say(c, "Qızıl üzük 585");
    vi.stubGlobal("fetch", vi.fn(server.fetch));
    expect(await c.flush(true)).toBe(true);
    expect(server.messages.filter((m) => "text" in m.content)).toHaveLength(1);
    // The browser never heard the answer: that save is its own, not another device's.
    c.close();
    const again = open();
    expect(again.get().messages.some((m) => "say" in m && m.say === "otherDevice")).toBe(false);
    expect(again.get().items).toHaveLength(1);
    await again.flush();
    expect(server.messages.filter((m) => "text" in m.content)).toHaveLength(1);
  });

  it("one message the server refuses does not hold back the others", async () => {
    const c = open();
    say(c, "Qızıl üzük 585");
    const bad = c.get().messages[1].id;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as SyncBody;
        return body.messages.some((m) => m.id === bad)
          ? new Response("{}", { status: 400 })
          : server.fetch(path, init);
      }),
    );
    expect(await c.flush()).toBe(true);
    const ids = server.messages.map((m) => m.id);
    expect(ids).not.toContain(bad);
    expect(ids).toHaveLength(c.get().messages.length - 1);
  });

  it("a sign-out sends what an earlier page view did not, then the browser is empty", async () => {
    const c = open();
    server.down = true;
    say(c, "Qızıl üzük 585");
    await c.flush();
    c.close();
    server.down = false;
    vi.useRealTimers();
    await leaveChats();
    forgetChats();
    expect(server.messages.some((m) => "text" in m.content)).toBe(true);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("sent pieces of earlier days leave the saved state", async () => {
    const c = open();
    say(c, "Qızıl üzük 585");
    const id = c.get().items[0].id;
    c.dispatch({ type: "saved", item: id, productId: 5 });
    c.dispatch({ type: "sentAll", count: 1, documents: false });
    await c.flush();
    expect(server.stop).toMatchObject({ sent: 1, open: [] });
    vi.setSystemTime(TUESDAY);
    say(c, "Gümüş üzük 925");
    await c.flush();
    c.close();
    vi.setSystemTime(WEDNESDAY);
    const next = open();
    expect(next.get().items.map((i) => i.sent ?? false)).toEqual([false]);
  });

  it("the state for the server has no messages", () => {
    const c = open();
    say(c, "Qızıl üzük 585");
    expect(forServer(c.get()).messages).toEqual([]);
  });
});
