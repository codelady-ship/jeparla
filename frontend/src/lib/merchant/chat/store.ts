import { PRODUCT_CHAT_KEY as KEY } from "./forget";
import { emptyChat, type ChatState } from "./machine";
import { LONG_NUMBER } from "./understand";

/**
 * The chat kept in this browser, one per store, so a closed tab goes on where it stopped. The photos and their values
 * are private drafts on the server as well; no password, phone or tax number is ever written here.
 */
const KEEP_MESSAGES = 150;

/** What is written to localStorage: long numbers masked, only the last messages, photos that are still used. */
export function forStorage(s: ChatState): ChatState {
  const mask = (text: string) => text.replace(LONG_NUMBER, "***");
  const messages = s.messages
    .slice(-KEEP_MESSAGES)
    .map((m) => (m.from === "me" && m.text ? { ...m, text: mask(m.text) } : m));
  const used = new Set([
    ...s.items.flatMap((i) => i.photos),
    ...(s.group?.photos ?? []),
    ...messages.flatMap((m) => (m.from === "me" ? (m.photos ?? []) : [])),
  ]);
  return {
    ...s,
    messages,
    items: s.items.map((i) => ({
      ...i,
      said: mask(i.said),
      values: {
        ...i.values,
        name: mask(i.values.name),
        description: mask(i.values.description),
      },
    })),
    question:
      s.question?.kind === "conflict" ? { ...s.question, text: mask(s.question.text) } : s.question,
    group: s.group && { ...s.group, text: mask(s.group.text) },
    photos: Object.fromEntries(Object.entries(s.photos).filter(([k]) => used.has(k))),
  };
}

export function saveChat(storeId: number, s: ChatState): boolean {
  try {
    localStorage.setItem(KEY + storeId, JSON.stringify(forStorage(s)));
    return true;
  } catch {
    // Private mode or no space left: the drafts on the server are still there.
    return false;
  }
}

/** The saved chat; an upload that was cut off is a failed one, because the photo itself is gone. */
export function loadChat(storeId: number): ChatState | null {
  try {
    const raw = localStorage.getItem(KEY + storeId);
    const s = raw ? (JSON.parse(raw) as ChatState) : null;
    if (s?.version !== 1 || !Array.isArray(s.messages) || !Array.isArray(s.items)) return null;
    for (const p of Object.values(s.photos)) if (p.upload !== "sent") p.upload = "failed";
    return { ...emptyChat(), ...s };
  } catch {
    return null;
  }
}
