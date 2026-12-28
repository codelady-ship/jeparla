import { bakuDayStart } from "./day";
import {
  isComplete,
  openItems,
  type CatalogNews,
  type ChatItem,
  type ChatState,
  type Closed,
  type Message,
} from "./machine";
import type { Line, Stop } from "./stop";
import { LONG_NUMBER, type ChatOptions, type ChatValues } from "./understand";

/**
 * The chat as the server keeps it (#632): append-only, bot lines as keys and parameters. A card and the list before
 * sending change on the screen, so what they said at that moment goes with them.
 */
export type KeptContent =
  | { text?: string; photos?: string[] }
  | Line
  | { card: string; values: ChatValues; photos: string[] }
  | { list: { ready: number; rest: number } }
  | { closing: Closed }
  | { news: CatalogNews }
  | { resume: Stop };

export type KeptMessage = { id: string; at: string; from: "SELLER" | "BOT"; content: KeptContent };

/** Long numbers (phones, tax and card numbers) are not kept anywhere. */
export const mask = (text: string) => text.replace(LONG_NUMBER, "***");

export const maskValues = (v: ChatValues): ChatValues => ({
  ...v,
  name: mask(v.name),
  description: mask(v.description),
});

export function toKept(m: Message, s: ChatState, options: ChatOptions): KeptMessage {
  const { id, at } = m;
  if (m.from === "me")
    return {
      id,
      at,
      from: "SELLER",
      content: { ...(m.text && { text: mask(m.text) }), ...(m.photos && { photos: m.photos }) },
    };
  const bot = (content: KeptContent): KeptMessage => ({ id, at, from: "BOT", content });
  if ("card" in m) {
    const item = s.items.find((i) => i.id === m.card);
    return bot({
      card: m.card,
      values: maskValues(item?.values ?? ({} as ChatValues)),
      photos: item?.photos ?? [],
    });
  }
  if ("summary" in m) {
    const open = openItems(s);
    const ready = open.filter((i) => isComplete(s, i, options)).length;
    return bot({ list: { ready, rest: open.length - ready } });
  }
  if ("closing" in m) return bot({ closing: m.closing });
  if ("news" in m) return bot({ news: m.news });
  if ("resume" in m) return bot({ resume: m.resume });
  return bot({
    say: m.say,
    ...(m.params && { params: m.params }),
    ...(m.photo && { photo: m.photo }),
  });
}

/** Null for what only belongs to its moment: the list before sending is made new when it is asked for. */
function fromKept({ id, at, from, content }: KeptMessage): Message | null {
  if (from === "SELLER") return { id, at, from: "me", ...(content as object) };
  if ("card" in content) return { id, at, from: "bot", card: content.card };
  if ("list" in content) return null;
  return { id, at, from: "bot", ...content } as Message;
}

/** The messages of the screen with those of the server among them, in the order they were written. */
export function withKept(live: Message[], kept: KeptMessage[], items: ChatItem[]): Message[] {
  const known = new Set(live.map((m) => m.id));
  const more = kept.flatMap((k) => (known.has(k.id) ? [] : (fromKept(k) ?? [])));
  // The screen may have moved an open question below later news: only new messages need sorting.
  const all = more.length
    ? [...live, ...more].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    : live;
  const cards = new Map<string, string>();
  for (const m of all) if ("card" in m) cards.set(m.card, m.id);
  const there = new Set(items.map((i) => i.id));
  const resume = all.findLast((m) => "resume" in m)?.id;
  return all.filter((m) => {
    if ("card" in m) return there.has(m.card) && cards.get(m.card) === m.id;
    return !("resume" in m) || m.id === resume;
  });
}

/** Where the last day on which the seller wrote begins; null while they have not written. */
export function lastDayStart(messages: Message[]): string | null {
  const last = messages.findLast((m) => m.from === "me");
  return last ? bakuDayStart(last.at) : null;
}
