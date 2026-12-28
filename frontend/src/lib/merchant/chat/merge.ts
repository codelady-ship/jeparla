import { MAX_IMAGES } from "@/lib/merchant/schemas";
import { emptyChat, type ChatItem, type ChatState } from "./machine";

/** The pieces as they were at the last save, by id: shows which side changed one since. */
export type Base = Record<string, string>;

/** The database does not keep the order of the fields. */
const text = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );

export const baseOf = (items: ChatItem[]): Base =>
  Object.fromEntries(items.map((i) => [i.id, text(i)]));

/** The same pieces and the same open question, for example the own save that got no answer. */
export const sameWork = (a: ChatState, b: ChatState) => {
  const work = ({ items, group, question }: ChatState) => text({ items, group, question });
  return work(a) === work(b);
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Changed on both sides: what was changed here goes on top of theirs, value by value. */
function both(before: ChatItem, ours: ChatItem, theirs: ChatItem): ChatItem {
  const pick = <T extends object>(b: T, o: T, t: T): T => ({
    ...t,
    ...Object.fromEntries(Object.entries(o).filter(([k, v]) => !same(v, b[k as keyof T]))),
  });
  return {
    ...pick(before, ours, theirs),
    values: pick(before.values, ours.values, theirs.values),
    photos: same(before.photos, ours.photos)
      ? theirs.photos
      : same(before.photos, theirs.photos)
        ? ours.photos
        : [...new Set([...theirs.photos, ...ours.photos])].slice(0, MAX_IMAGES),
  };
}

/**
 * The chat went on on another device while this one had changes of its own (#632). Piece by piece: a change made on
 * only one device is kept, of two changes of the same value the one made here; a piece made here stays and one deleted
 * there is gone. A piece that was sent stays sent, whoever sent it. The open question is the server's, or ours when it
 * has none.
 */
export function mergeStates(base: Base, local: ChatState, remote: ChatState): ChatState {
  const mine = new Map(local.items.map((i) => [i.id, i]));
  const items: ChatItem[] = remote.items.flatMap((theirs) => {
    const ours = mine.get(theirs.id);
    mine.delete(theirs.id);
    // Deleted here since the last save, and not touched there.
    if (!ours) return base[theirs.id] === text(theirs) ? [] : [theirs];
    if (ours.sent && !theirs.sent) return [ours];
    const before = base[theirs.id];
    if (theirs.sent || !before || before === text(ours)) return [theirs];
    return [before === text(theirs) ? ours : both(JSON.parse(before) as ChatItem, ours, theirs)];
  });
  // Made here from the drafts of the server while it could not be reached: the same photos as a piece of the chat.
  const drafts = new Set(
    remote.items.flatMap((i) => i.photos.map((k) => remote.photos[k]?.draftId)).filter(Boolean),
  );
  const noteIds = new Set(remote.items.map((i) => i.noteId).filter(Boolean));
  const again = (i: ChatItem) =>
    noteIds.has(i.noteId) || i.photos.some((k) => drafts.has(local.photos[k]?.draftId));
  items.push(...[...mine.values()].filter((i) => i.sent || (!(i.id in base) && !again(i))));
  const there = new Set(items.filter((i) => !i.sent).map((i) => i.id));
  const used = new Set(items.flatMap((i) => i.photos));
  const group = remote.group ?? local.group;
  const left = group && { ...group, photos: group.photos.filter((k) => !used.has(k)) };
  const photos = { ...local.photos, ...remote.photos };
  // An upload of this page is known here only.
  for (const [key, p] of Object.entries(local.photos))
    if (p.upload !== "failed" && photos[key].upload !== "sent") photos[key] = p;
  const asked = remote.question ?? local.question;
  const lost =
    asked &&
    (("item" in asked && !there.has(asked.item)) ||
      (["group", "pair", "restore"].includes(asked.kind) && !left?.photos.length));
  return {
    ...emptyChat(),
    ...remote,
    items,
    photos,
    group: left?.photos.length ? left : null,
    question: lost ? null : asked,
    attachTo: null,
    tipped: local.tipped || remote.tipped,
    stoneNoted: local.stoneNoted || remote.stoneNoted,
    messages: local.messages,
  };
}
