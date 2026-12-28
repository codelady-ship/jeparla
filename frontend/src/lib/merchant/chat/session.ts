import { lastDayStart, toKept, withKept, type KeptMessage } from "./log";
import { emptyChat, step, type ChatEvent, type ChatState } from "./machine";
import { baseOf, mergeStates, sameWork, type Base } from "./merge";
import { readChat, readOlder, sendChat, type RemoteChat, type SyncBody } from "./remote";
import { stopOf } from "./stop";
import { forServer, loadChat, saveChat } from "./store";
import type { ChatOptions } from "./understand";

/** Earlier messages above the chat, loaded when they are asked for. */
export type Older = { messages: KeptMessage[]; more: boolean; loading: boolean; failed: boolean };

/** One chat of one store in this page: the state outside React, saved after every step. */
export type ChatSession = {
  get(): ChatState;
  older(): Older;
  subscribe(cb: () => void): () => void;
  dispatch(event: ChatEvent): ChatState;
  /** The page was read again: the store may sell something else now. */
  setOptions(options: ChatOptions): void;
  /** False when the browser refused to keep the last change. */
  kept(): boolean;
  loadOlder(): Promise<void>;
  /** Sends what the server does not have yet; true when it has everything. */
  flush(closing?: boolean): Promise<boolean>;
  /** Back in sight: takes what another device wrote meanwhile, and says where the chat stopped after a pause. */
  resume(): Promise<void>;
  /** Signed out: nothing is written to the browser any more. */
  close(): void;
};

export type RestoredDraft = {
  key: string;
  draftId: number;
  text: string | null;
  name: string | null;
};

export const EMPTY: ChatState = emptyChat();
export const NOTHING_OLDER: Older = { messages: [], more: false, loading: false, failed: false };

/** In place of a chat whose seller signed out: shows nothing and writes nothing. */
export const CLOSED: ChatSession = {
  get: () => EMPTY,
  older: () => NOTHING_OLDER,
  subscribe: () => () => undefined,
  dispatch: () => EMPTY,
  setOptions: () => undefined,
  kept: () => true,
  loadOlder: async () => undefined,
  flush: async () => true,
  resume: async () => undefined,
  close: () => undefined,
};

/** What this browser knows about the copy on the server. */
export type Sync = {
  version: number;
  base: Base;
  /** Messages the server does not have yet, oldest first. */
  outbox: KeptMessage[];
  /** The state changed since the last save. */
  dirty: boolean;
};

const BATCH = 50;
const SOON_MS = 800;
const RETRY_MS = 5_000;
const RETRY_MAX_MS = 60_000;
/** A seller who was away for longer is told where the chat stopped. */
export const AWAY_MS = 30 * 60_000;

const time = (iso: string) => new Date(iso).getTime();

/**
 * Opens the chat of a store: what this browser kept and what the server has, or the unfinished drafts of the server.
 * `drafts` is null when they could not be read: then nothing is taken for deleted. `remote` is the chat of the server,
 * null when it could not be reached (it is tried again later); without it the chat stays in this browser.
 */
export function openChat(
  storeId: number,
  storeName: string,
  options: ChatOptions,
  drafts: RestoredDraft[] | null,
  remote?: RemoteChat | null,
): ChatSession {
  const listeners = new Set<() => void>();
  const env = {
    options,
    now: () => new Date().toISOString(),
    newId: () => crypto.randomUUID(),
  };
  const synced = remote !== undefined;
  /** This page: its own earlier save is not another device's. */
  const device = crypto.randomUUID();
  const saved = loadChat(storeId);
  const sync: Sync = saved?.sync ?? { version: 0, base: {}, outbox: [], dirty: true };
  let state = saved?.state ?? emptyChat();
  // A chat of the time when it was kept in the browser only: all of it goes to the server.
  if (saved && !saved.sync) sync.outbox = state.messages.map((m) => toKept(m, state, options));
  let older: Older = NOTHING_OLDER;
  /** Earlier messages that are here already, and the first one the server sent. */
  let held: KeptMessage[] = [];
  let cursor: number | null = null;
  /** The server has nothing before `cursor`. */
  let allRead = !remote?.hasOlder;
  let kept = true;
  let closed = false;
  let size = BATCH;
  let failures = 0;
  let refused = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sending: Promise<boolean> | null = null;

  const save = () => {
    if (!closed) kept = saveChat(storeId, state, synced ? sync : undefined);
  };
  const emit = () => listeners.forEach((l) => l());
  const run = (event: ChatEvent) => {
    const known = new Set(state.messages.map((m) => m.id));
    state = step(state, event, env);
    if (!synced) return;
    for (const m of state.messages)
      if (!known.has(m.id)) sync.outbox.push(toKept(m, state, env.options));
    sync.dirty = true;
  };
  const later = (ms: number) => {
    if (!synced || closed || refused) return;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  };

  /** Puts the server's chat under what is here; true when both had changed. */
  const take = (chat: RemoteChat): boolean => {
    let both = false;
    if (chat.state && chat.version !== sync.version) {
      both = sync.dirty && state.messages.length > 0 && !sameWork(forServer(state), chat.state);
      if (both && (chat.state.question || chat.state.group)) run({ type: "settle" });
      state = both
        ? mergeStates(sync.base, state, chat.state)
        : { ...emptyChat(), ...chat.state, messages: state.messages };
      sync.base = baseOf(chat.state.items);
      sync.dirty = both;
    }
    sync.version = chat.version;
    return both;
  };

  /** Only the last day on which the seller wrote stays on the screen; the rest waits above it. */
  const lastDay = (chat: RemoteChat | null) => {
    const day = lastDayStart(state.messages);
    if (!day) return;
    const early = new Set(state.messages.filter((m) => time(m.at) < time(day)).map((m) => m.id));
    if (early.size === 0) return;
    // The server gives the others again when they are asked for.
    const here = new Map([...(chat?.messages ?? []), ...sync.outbox].map((k) => [k.id, k]));
    held = [...here.values(), ...held]
      .filter((k, i, all) => time(k.at) < time(day) && all.findIndex((o) => o.id === k.id) === i)
      .sort((a, b) => time(a.at) - time(b.at));
    // Without the server the messages kept here are all there is.
    if (!chat?.messages.length)
      for (const m of state.messages)
        if (early.has(m.id) && !here.has(m.id)) held.push(toKept(m, state, env.options));
    held.sort((a, b) => time(a.at) - time(b.at));
    older = { ...older, more: held.length > 0 || !allRead };
    const messages = state.messages.filter((m) => !early.has(m.id));
    // Sent pieces of earlier days are read in the history: the state does not grow for ever.
    const shown = new Set(messages.flatMap((m) => ("card" in m ? m.card : [])));
    const items = state.items.filter((i) => !i.sent || shown.has(i.id));
    if (items.length < state.items.length) sync.dirty = true;
    state = { ...state, messages, items };
  };

  const wasAway = () => {
    const last = state.messages.findLast((m) => m.from === "me");
    return last !== undefined && Date.now() - time(last.at) > AWAY_MS;
  };

  if (remote) {
    take(remote);
    state = { ...state, messages: withKept(state.messages, remote.messages, state.items) };
    cursor = remote.messages[0]?.seq ?? null;
  }
  if (state.messages.length === 0) run({ type: "start", name: storeName, restore: drafts ?? [] });
  else {
    const before = state;
    state = dropGone(state, drafts);
    if (state.items.length !== before.items.length) sync.dirty = true;
    older = { ...NOTHING_OLDER, more: !allRead };
    lastDay(remote ?? null);
    if (synced && (!saved || wasAway())) run({ type: "resume" });
  }
  save();
  if (sync.outbox.length > 0 || sync.dirty) later(0);

  async function refresh(): Promise<boolean> {
    const chat = await readChat();
    if (!chat || closed) return false;
    const day = lastDayStart(state.messages);
    const both = take(chat);
    const shown = new Set([...held, ...older.messages].map((k) => k.id));
    const fresh = chat.messages.filter(
      (m) => !shown.has(m.id) && (!day || time(m.at) >= time(day)),
    );
    state = { ...state, messages: withKept(state.messages, fresh, state.items) };
    if (both) run({ type: "say", say: "otherDevice" });
    if (cursor === null && chat.messages.length > 0) {
      cursor = chat.messages[0].seq;
      allRead = !chat.hasOlder;
      older = { ...older, more: held.length > 0 || chat.hasOlder };
    }
    save();
    emit();
    return true;
  }

  /** One request; "again" when there may be more to send. */
  async function send(): Promise<"again" | "done" | "failed"> {
    if (closed) return "failed";
    const batch = sync.outbox.slice(0, size);
    const withState = sync.dirty && sync.outbox.length <= batch.length;
    if (batch.length === 0 && !withState) return "done";
    const copy = withState ? forServer(state) : null;
    if (withState) sync.dirty = false;
    const answer = await sendChat(request(batch, copy));
    if (!answer.ok) {
      if (withState) sync.dirty = true;
      if (answer.status === 400 && (batch.length > 0 || withState)) {
        // Something in it is not taken: one at a time, so only that one is left out.
        if (batch.length > 1) size = 1;
        else if (batch.length === 1) sync.outbox.shift();
        else {
          sync.dirty = false;
          return "failed";
        }
        return "again";
      }
      refused = answer.status === 403;
      return "failed";
    }
    const gone = new Set(batch.map((m) => m.id));
    sync.outbox = sync.outbox.filter((m) => !gone.has(m.id));
    if (sync.outbox.length === 0) size = BATCH;
    if (copy && answer.stored)
      Object.assign(sync, { version: answer.version, base: baseOf(copy.items) });
    if (withState && !answer.stored) {
      sync.dirty = true;
      if (!(await refresh())) return "failed";
    }
    save();
    return "again";
  }

  const request = (messages: KeptMessage[], copy: ChatState | null): SyncBody => ({
    storeId,
    device,
    baseVersion: sync.version,
    messages,
    state: copy,
    stop: copy && stopOf(state, env.options),
  });

  /**
   * The page may be gone before any answer: one request, also while another is on its way. What it holds stays in the
   * outbox; the server takes a message once.
   */
  async function sendLast(): Promise<boolean> {
    if (sync.outbox.length === 0 && !sync.dirty) return true;
    const { ok } = await sendChat(request(sync.outbox.slice(0, BATCH), forServer(state)), true);
    return ok;
  }

  function flush(closing = false): Promise<boolean> {
    if (!synced || closed || refused) return Promise.resolve(!synced);
    if (closing) return sendLast();
    clearTimeout(timer);
    sending ??= (async () => {
      let result: Awaited<ReturnType<typeof send>> = "again";
      // Two devices that write at the same moment take turns; this only guards against never ending.
      for (let i = 0; i < 500 && result === "again"; i++) result = await send();
      failures = result === "failed" ? failures + 1 : 0;
      sending = null;
      if (result === "failed") later(Math.min(RETRY_MS * 2 ** (failures - 1), RETRY_MAX_MS));
      return result === "done";
    })();
    return sending;
  }

  return {
    get: () => state,
    older: () => older,
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    dispatch(event) {
      run(event);
      save();
      later(SOON_MS);
      emit();
      return state;
    },
    setOptions(next) {
      env.options = next;
    },
    kept: () => kept,
    async loadOlder() {
      if (older.loading) return;
      if (held.length > 0) {
        older = {
          ...older,
          messages: [...held, ...older.messages],
          more: !allRead,
        };
        held = [];
        return emit();
      }
      if (cursor === null) return;
      older = { ...older, loading: true, failed: false };
      emit();
      const page = await readOlder(cursor);
      if (closed) return;
      if (!page) older = { ...older, loading: false, failed: true };
      else {
        const known = new Set([...older.messages, ...state.messages].map((m) => m.id));
        cursor = page.messages[0]?.seq ?? cursor;
        allRead = !page.hasOlder;
        older = {
          messages: [...page.messages.filter((m) => !known.has(m.id)), ...older.messages].sort(
            (a, b) => time(a.at) - time(b.at),
          ),
          more: page.hasOlder,
          loading: false,
          failed: false,
        };
      }
      emit();
    },
    flush,
    async resume() {
      if (!synced || closed) return;
      await flush();
      const before = state;
      if (!(await refresh())) return;
      if (wasAway()) {
        lastDay(null);
        run({ type: "resume" });
      }
      if (state === before) return;
      save();
      later(SOON_MS);
      emit();
    },
    close() {
      closed = true;
      clearTimeout(timer);
    },
  };
}

/** Photos whose draft was used in the form or deleted elsewhere leave the chat; a piece without any photo goes too. */
export function dropGone(s: ChatState, drafts: RestoredDraft[] | null): ChatState {
  if (!drafts) return s;
  const there = new Set(drafts.map((d) => d.draftId));
  const gone = (key: string) => {
    const p = s.photos[key];
    return !p || (p.draftId !== null && !p.imageId && !there.has(p.draftId));
  };
  const items = s.items.flatMap((item) => {
    // A create without an answer may have used its drafts: the retry with the same key finds out.
    if (item.sent || item.tried) return [item];
    const photos = item.photos.filter((k) => !gone(k));
    return photos.length > 0 || item.photos.length === 0 ? [{ ...item, photos }] : [];
  });
  const left = new Set(items.map((i) => i.id));
  const group = s.group && { ...s.group, photos: s.group.photos.filter((k) => !gone(k)) };
  const q = s.question;
  const lost =
    q &&
    (("item" in q && !left.has(q.item)) ||
      (q.kind === "photo" && gone(q.photo)) ||
      (["group", "pair", "restore"].includes(q.kind) && !group?.photos.length));
  return {
    ...s,
    items,
    group: group?.photos.length ? group : null,
    question: lost ? null : q,
    messages: s.messages.filter((m) => !("card" in m) || left.has(m.card)),
  };
}
