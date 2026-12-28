import { bakuDayStart } from "./day";
import {
  asksByName,
  missingFields,
  openItems,
  photoOpen,
  type AskField,
  type ChatState,
} from "./machine";
import { LONG_NUMBER, type ChatOptions } from "./understand";

/** A bot line as it is kept: the key of the text and its parameters. */
export type Line = { say: string; params?: Record<string, string | number>; photo?: string };

/** Where the chat stopped (#632), read from its real state: nothing here is guessed. */
export type Stop = {
  /** When the seller last wrote. */
  at: string;
  /** Products sent to review on that day. */
  sent: number;
  /** Products not sent yet and what each still lacks; "photo" also when a photo did not go. */
  open: { name: string; missing: AskField[]; photo?: string }[];
  /** The question that got no answer. */
  question: Line | null;
};

/** The open question as the bot asks it. */
export function questionLine(s: ChatState): Line | null {
  const q = s.question;
  if (!q) return null;
  const count = s.group?.photos.length ?? 0;
  const photoOf = (id: string) => s.items.find((i) => i.id === id)?.photos[0];
  const about = (say: string, id: string): Line => {
    const photo = photoOf(id);
    return { say, ...(photo && openItems(s).length > 1 && { photo }) };
  };
  switch (q.kind) {
    case "field": {
      const asked = s.items.find((i) => i.id === q.item);
      if (q.field === "photo" && asked && asksByName(s, asked))
        return { say: "ask.photoOf", params: { name: asked.values.name } };
      return about(`ask.${q.field}`, q.item);
    }
    case "photo": {
      const photo = s.photos[q.photo];
      return {
        say: `photo.${photo?.fault ?? "choose"}`,
        ...(photo?.reason && { params: { reason: photo.reason } }),
        photo: q.photo,
      };
    }
    case "group":
    case "pair":
    case "restore":
      return { say: `ask.${q.kind}`, params: { count } };
    case "conflict":
    case "remove":
      return about(`ask.${q.kind}`, q.item);
  }
}

/** Null while the seller has written nothing: then there is nothing to go back to. */
export function stopOf(s: ChatState, options: ChatOptions): Stop | null {
  const at = s.messages.findLast((m) => m.from === "me")?.at;
  if (!at) return null;
  const day = bakuDayStart(at);
  const line = questionLine(s);
  return {
    at,
    sent: s.messages.reduce((n, m) => ("closing" in m && m.at >= day ? n + m.closing.count : n), 0),
    open: openItems(s).map((item) => {
      const missing = missingFields(item, options);
      const stuck = item.photos.some(
        (k) => s.photos[k]?.upload === "failed" || photoOpen(s.photos[k]),
      );
      if (stuck && !missing.includes("photo")) missing.unshift("photo");
      return {
        name: item.values.name.replace(LONG_NUMBER, "***"),
        missing,
        ...(item.photos[0] && { photo: item.photos[0] }),
      };
    }),
    question: line && { say: line.say, ...(line.params && { params: line.params }) },
  };
}
