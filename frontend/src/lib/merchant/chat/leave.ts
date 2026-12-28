import { PRODUCT_CHAT_KEY } from "./forget";
import { toKept } from "./log";
import type { ChatOptions } from "./understand";
import { sendChat } from "./remote";
import { forServer, loadChat } from "./store";

/** The labels are not needed for what is sent here. */
const NO_OPTIONS: ChatOptions = {
  sellerKind: "MIXED",
  categories: [],
  finenesses: [],
  materials: [],
};
const BATCH = 50;

/**
 * Before a sign-out clears this browser: chats of an earlier page view that did not reach the server yet (#632). The
 * server refuses the chat of another store.
 */
export async function sendLeft(skip: ReadonlySet<number>) {
  const ids = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "")
    .filter((key) => key.startsWith(PRODUCT_CHAT_KEY))
    .map((key) => Number(key.slice(PRODUCT_CHAT_KEY.length)))
    .filter((id) => id > 0 && !skip.has(id));
  for (const storeId of ids) {
    const saved = loadChat(storeId);
    if (!saved) continue;
    const { state, sync } = saved;
    const left = sync ? sync.outbox : state.messages.map((m) => toKept(m, state, NO_OPTIONS));
    if (left.length === 0 && !sync?.dirty) continue;
    const device = crypto.randomUUID();
    for (let i = 0; i === 0 || i < left.length; i += BATCH) {
      const last = i + BATCH >= left.length;
      const answer = await sendChat({
        storeId,
        device,
        baseVersion: sync?.version ?? 0,
        messages: left.slice(i, i + BATCH),
        state: last && (!sync || sync.dirty) ? forServer(state) : null,
        stop: null,
      });
      if (!answer.ok) break;
    }
  }
}
