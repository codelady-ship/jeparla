import { PRODUCT_CHAT_KEY as KEY } from "./forget";
import { mask, maskValues } from "./log";
import { emptyChat, type ChatState } from "./machine";
import type { Sync } from "./session";

/**
 * The chat kept in this browser, one per store, so a closed tab goes on where it stopped. The photos and their values
 * are private drafts on the server as well; no password, phone or tax number is ever written here.
 */
const KEEP_MESSAGES = 150;

/** What is written to localStorage: long numbers masked, only the last messages, photos that are still used. */
export function forStorage(s: ChatState): ChatState {
  const messages = s.messages
    .slice(-KEEP_MESSAGES)
    .map((m) => (m.from === "me" && m.text ? { ...m, text: mask(m.text) } : m));
  const used = new Set([
    ...s.items.flatMap((i) => i.photos),
    ...(s.group?.photos ?? []),
    ...(s.question?.kind === "conflict" ? (s.question.photos ?? []) : []),
    ...messages.flatMap((m) => (m.from === "me" ? (m.photos ?? []) : [])),
  ]);
  return {
    ...s,
    messages,
    items: s.items.map((i) => ({
      ...i,
      said: mask(i.said),
      values: maskValues(i.values),
    })),
    question:
      s.question?.kind === "conflict" ? { ...s.question, text: mask(s.question.text) } : s.question,
    group: s.group && { ...s.group, text: mask(s.group.text) },
    photos: Object.fromEntries(Object.entries(s.photos).filter(([k]) => used.has(k))),
  };
}

/** What the server keeps of the state: the messages go there one by one. */
export const forServer = (s: ChatState): ChatState => forStorage({ ...s, messages: [] });

/** An upload that was cut off is a failed one: the photo itself is only in the page that sent it. */
export function cutUploads(s: ChatState): ChatState {
  for (const p of Object.values(s.photos)) if (p.upload !== "sent") p.upload = "failed";
  return s;
}

export function saveChat(storeId: number, s: ChatState, sync?: Sync): boolean {
  try {
    localStorage.setItem(
      KEY + storeId,
      JSON.stringify({ ...forStorage(s), ...(sync && { sync }) }),
    );
    return true;
  } catch {
    // Private mode or no space left: the drafts on the server are still there.
    return false;
  }
}

/** The saved chat; `sync` is missing in one of the time when it was kept in the browser only. */
export function loadChat(storeId: number): { state: ChatState; sync?: Sync } | null {
  try {
    const raw = localStorage.getItem(KEY + storeId);
    const s = raw ? (JSON.parse(raw) as ChatState & { sync?: Sync }) : null;
    if (s?.version !== 1 || !Array.isArray(s.messages) || !Array.isArray(s.items)) return null;
    const { sync, ...state } = s;
    return { state: cutUploads({ ...emptyChat(), ...state }), ...(sync && { sync }) };
  } catch {
    return null;
  }
}
