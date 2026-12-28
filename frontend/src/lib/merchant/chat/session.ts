import { emptyChat, step, type ChatEvent, type ChatState } from "./machine";
import { loadChat, saveChat } from "./store";
import type { ChatOptions } from "./understand";

/** One chat of one store in this page: the state outside React, saved after every step. */
export type ChatSession = {
  get(): ChatState;
  subscribe(cb: () => void): () => void;
  dispatch(event: ChatEvent): ChatState;
  /** The page was read again: the store may sell something else now. */
  setOptions(options: ChatOptions): void;
  /** False when the browser refused to keep the last change. */
  kept(): boolean;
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

/** In place of a chat whose seller signed out: shows nothing and writes nothing. */
export const CLOSED: ChatSession = {
  get: () => EMPTY,
  subscribe: () => () => undefined,
  dispatch: () => EMPTY,
  setOptions: () => undefined,
  kept: () => true,
  close: () => undefined,
};

/**
 * Opens the chat of a store: what this browser kept, or the unfinished drafts of the server. `drafts` is null when they
 * could not be read: then nothing is taken for deleted.
 */
export function openChat(
  storeId: number,
  storeName: string,
  options: ChatOptions,
  drafts: RestoredDraft[] | null,
): ChatSession {
  const listeners = new Set<() => void>();
  const env = {
    options,
    now: () => new Date().toISOString(),
    newId: () => crypto.randomUUID(),
  };
  const saved = loadChat(storeId);
  let state = saved ? dropGone(saved, drafts) : emptyChat();
  let kept = true;
  let closed = false;
  if (!saved) {
    state = step(state, { type: "start", name: storeName, restore: drafts ?? [] }, env);
    kept = saveChat(storeId, state);
  }
  return {
    get: () => state,
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    dispatch(event) {
      state = step(state, event, env);
      if (!closed) kept = saveChat(storeId, state);
      listeners.forEach((l) => l());
      return state;
    },
    setOptions(next) {
      env.options = next;
    },
    kept: () => kept,
    close() {
      closed = true;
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
