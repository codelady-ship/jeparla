import { MAX_IMAGES } from "@/lib/merchant/schemas";
import type { FashionMaterial, MetalType } from "@/types/api";
import type { PhotoFault } from "./quality";
import { questionLine, stopOf, type Stop } from "./stop";
import {
  cleanMessage,
  correction,
  EMPTY_VALUES,
  finenessesOf,
  finenessSaid,
  saysAll,
  statesPrice,
  isDone,
  isFix,
  isKeep,
  isLater,
  isNo,
  isSame,
  isSeparate,
  isUnknown,
  isYes,
  labelsName,
  looseNumbers,
  namesOtherKind,
  namesPiece,
  namesStone,
  readAnswer,
  readMessage,
  splitPieces,
  type ChatField,
  type ChatOptions,
  type ChatValues,
} from "./understand";

/**
 * The product chat (#611) as plain data: what was said, which pieces it is about and what the bot asks next. `step` is
 * pure, so the whole conversation is tested without a browser; the screen only draws the state and does the uploads.
 *
 * One question is open at a time. The bot never fills in what was not said: an answer it cannot read is asked again.
 */

export type ChatPhoto = {
  key: string;
  /** The private draft on the server; null until the upload ended. */
  draftId: number | null;
  upload: "sending" | "sent" | "failed";
  fault: PhotoFault | "refused" | null;
  /** The API's reason for "refused". */
  reason?: string;
  /** The seller wants it as it is. */
  kept?: boolean;
  /** Attached to a saved product: the stored photo's id. */
  imageId?: number;
};

export type ChatItem = {
  id: string;
  photos: string[];
  /** The server's draft of the values while there is no photo; its photo's draft keeps them afterwards. */
  noteId?: number;
  values: ChatValues;
  /** What was written about it, to narrow the choices of a question. */
  said: string;
  /** Fields the seller wants to give later. */
  skipped: AskField[];
  /** Idempotency key of the create. */
  createKey: string;
  /** The create was sent: a repeat may find the product there. */
  tried?: boolean;
  productId?: number;
  sent?: boolean;
  error?: string;
};

/** A private draft of an earlier visit. */
export type RestoredDraft = {
  key: string;
  draftId: number;
  text: string | null;
  name: string | null;
  /** Only values: the photo is asked for. */
  noPhoto?: boolean;
};

export type AskField = ChatField | "photo";

export type Question =
  | { kind: "field"; item: string; field: AskField; numbers?: string[]; edit?: boolean }
  | { kind: "photo"; photo: string }
  /** Several photos came at once. */
  | { kind: "group" }
  /** As many lines as photos: is each photo its own line? */
  | { kind: "pair" }
  /** A second description of a piece that has one. */
  | { kind: "conflict"; item: string; text: string; photos?: string[] }
  | { kind: "remove"; item: string }
  /** Photos of an earlier visit. */
  | { kind: "restore" };

/** What the store and its products are waiting for (`catalog.ts`). */
export type CatalogNews = {
  state: "ready" | "partly" | "waiting" | "returned" | "rejected";
  approved: number;
  waiting: number;
  returned: number;
};

/** After products went to review. */
export type Closed = { count: number; documents: boolean; left?: number };

export type Message = { id: string; at: string } & (
  | { from: "me"; text?: string; photos?: string[] }
  | { from: "bot"; say: string; params?: Record<string, string | number>; photo?: string }
  | { from: "bot"; card: string }
  | { from: "bot"; summary: true }
  | { from: "bot"; closing: Closed }
  | { from: "bot"; news: CatalogNews }
  /** "This is where we stopped", at the start of a later visit. */
  | { from: "bot"; resume: Stop }
);

type NewMessage = Message extends infer M
  ? M extends Message
    ? Omit<M, "id" | "at">
    : never
  : never;

export type ChatState = {
  version: 1;
  items: ChatItem[];
  photos: Record<string, ChatPhoto>;
  messages: Message[];
  /** Photos that wait for "one piece or several", with what was written under them. */
  group: { photos: string[]; text: string } | null;
  question: Question | null;
  /** The next photos belong to this piece. */
  attachTo: string | null;
  /** "summary": the seller is done; "fill": first the missing values, then the list. */
  finishing: false | "summary" | "fill";
  /** The second-angle tip was given. */
  tipped: boolean;
  /** Pieces a warning about stones was given for. */
  stoneNoted: boolean;
};

export const emptyChat = (): ChatState => ({
  version: 1,
  items: [],
  photos: {},
  messages: [],
  group: null,
  question: null,
  attachTo: null,
  finishing: false,
  tipped: false,
  stoneNoted: false,
});

export type NewPhoto = { key: string; fault: PhotoFault | null };

export type ChatEvent =
  | {
      type: "start";
      name: string;
      restore?: RestoredDraft[];
    }
  | { type: "send"; text: string; photos: NewPhoto[] }
  | { type: "uploaded"; key: string; draftId: number }
  | { type: "uploadFailed"; key: string }
  | { type: "uploading"; key: string }
  /** The values are with the photo now: the draft without one is not needed. */
  | { type: "noteMoved"; item: string }
  /** `label` is how the button read: it becomes the seller's message. */
  | { type: "pick"; value: string; label: string }
  | { type: "retake"; key: string; photo: NewPhoto }
  | { type: "edit"; item: string; field: AskField }
  | { type: "morePhotos"; item: string }
  | { type: "remove"; item: string }
  | { type: "done"; label?: string }
  | { type: "tried"; item: string }
  | { type: "saved"; item: string; productId: number }
  | {
      type: "notSaved";
      item: string;
      error: string;
      productId?: number;
      attached?: Record<string, number>;
      refused?: Record<string, string>;
      /** The product is gone on the server: the next try makes it again. */
      gone?: boolean;
    }
  | { type: "sentAll"; count: number; documents: boolean }
  | { type: "news"; news: CatalogNews }
  /** The seller came back: says where the chat stopped. */
  | { type: "resume" }
  /** The button of that summary. */
  | { type: "goOn"; label: string }
  /** Before the chat of another device is taken: nothing that waits for an answer gets lost. */
  | { type: "settle" }
  | { type: "say"; say: string; params?: Record<string, string | number> };

export type ChatEnv = { options: ChatOptions; now: () => string; newId: () => string };

/** Pieces the seller still works on. */
export const openItems = (s: ChatState) => s.items.filter((i) => !i.sent);

/** A piece that came without its photo (#646): of several, only the name says which one is meant. */
export const asksByName = (s: ChatState, item: ChatItem) =>
  item.noteId !== undefined && item.values.name !== "" && openItems(s).length > 1;

/** What a piece still needs before it can go to review; the same rules as the product form. */
export function missingFields(item: ChatItem, options: ChatOptions): AskField[] {
  const v = item.values;
  const kind = options.sellerKind === "MIXED" ? v.kind : options.sellerKind;
  const out: AskField[] = [];
  if (item.photos.length === 0) out.push("photo");
  if (!v.category) out.push("category");
  if (kind === "FASHION") {
    if (!v.material) out.push("material");
  } else {
    if (!v.metal) out.push("metal");
    // Without a metal there is no list of finenesses to choose from yet.
    if (!v.fineness) out.push("fineness");
    if (!v.weight) out.push("weight");
  }
  if (!v.price) out.push("price");
  if (v.name.trim().length < 3) out.push("name");
  return out;
}

export const photoOpen = (p: ChatPhoto | undefined) => Boolean(p?.fault && !p.kept);

/** Everything is known and every photo is on the server. */
export const isComplete = (s: ChatState, item: ChatItem, options: ChatOptions) =>
  missingFields(item, options).length === 0 &&
  item.photos.every((k) => s.photos[k]?.upload === "sent" && !photoOpen(s.photos[k]));

const same = (a: string, b: string) => a === b || (a !== "" && b !== "" && Number(a) === Number(b));

/** Puts what was read into the piece; a metal and a bijouterie material exclude each other. */
export function merge(
  values: ChatValues,
  read: Partial<ChatValues>,
  options: ChatOptions,
): ChatValues {
  const next = { ...values, ...read };
  if (read.metal || read.kind === "PRECIOUS") next.material = "";
  if (read.material || read.kind === "FASHION") {
    next.metal = "";
    next.fineness = "";
  }
  if (next.fineness && !finenessesOf(next.metal, options).some((f) => f.value === next.fineness))
    next.fineness = "";
  return next;
}

const COMPARED = ["category", "metal", "material", "fineness", "weight", "price"] as const;
const conflicts = (values: ChatValues, read: Partial<ChatValues>) =>
  COMPARED.filter((f) => read[f] && values[f] && !same(values[f], read[f]));

export function step(state: ChatState, event: ChatEvent, env: ChatEnv): ChatState {
  const s: ChatState = structuredClone(state);
  const { options } = env;

  const push = (m: NewMessage) => {
    s.messages.push({ ...m, id: env.newId(), at: env.now() } as Message);
  };
  const say = (key: string, params?: Record<string, string | number>, photo?: string) =>
    push({ from: "bot", say: key, ...(params && { params }), ...(photo && { photo }) });
  const itemOf = (id: string) => s.items.find((i) => i.id === id);
  /** One card per piece: after a change it moves to the end of the chat. */
  const card = (item: ChatItem) => {
    s.messages = s.messages.filter((m) => !("card" in m && m.card === item.id));
    push({ from: "bot", card: item.id });
  };
  const add = (photos: string[]): ChatItem => {
    const item: ChatItem = {
      id: env.newId(),
      photos: photos.slice(0, MAX_IMAGES),
      values: { ...EMPTY_VALUES },
      said: "",
      skipped: [],
      createKey: env.newId(),
    };
    if (photos.length > MAX_IMAGES) say("tooManyPhotos", { max: MAX_IMAGES });
    s.items.push(item);
    return item;
  };

  /** "alyans 585", then "qızıl": the number was the fineness. */
  const put = (item: ChatItem, read: Partial<ChatValues>) => {
    const hadMetal = item.values.metal !== "";
    item.values = merge(item.values, read, options);
    if (!hadMetal && item.values.metal && !item.values.fineness)
      item.values.fineness = finenessSaid(item.said, item.values.metal, options) ?? "";
  };

  /** Reads a text about a piece; false when it said nothing the bot understands. */
  const tell = (item: ChatItem, text: string, read = readMessage(text, options)): boolean => {
    const taken = { ...read };
    // A name found by itself fills an empty one; "Ad: ..." and an answer to the question replace it.
    if (item.values.name && taken.name && !labelsName(text) && !asksName(item)) delete taken.name;
    if (item.values.description && taken.description) delete taken.description;
    item.said = `${item.said}\n${text}`.slice(-2000).trim();
    if (Object.keys(taken).length === 0) return false;
    put(item, taken);
    item.skipped = item.skipped.filter((f) => f === "photo" || !item.values[f]);
    return true;
  };
  /** "hamısı 925 əyardır": what the pieces are made of, for every open piece that does not say it yet. */
  const forAll = (from: ChatItem, read: Partial<ChatValues>) => {
    for (const item of openItems(s)) {
      if (item === from) continue;
      const v = item.values;
      if (read.metal && !v.metal && !v.material) v.metal = from.values.metal;
      if (read.fineness && v.metal === from.values.metal && !v.fineness)
        v.fineness = from.values.fineness;
      if (read.material && !v.material && !v.metal)
        item.values = merge(v, { kind: "FASHION", material: read.material }, options);
      item.skipped = item.skipped.filter((f) => f === "photo" || !item.values[f]);
    }
  };
  const asksName = (item: ChatItem) =>
    s.question?.kind === "field" && s.question.item === item.id && s.question.field === "name";

  const notes = (item: ChatItem, text: string) => {
    const other = namesOtherKind(text, options);
    if (other) say(other === "FASHION" ? "onlyPrecious" : "onlyFashion");
    if (namesStone(text) && !s.stoneNoted) {
      s.stoneNoted = true;
      say("stones");
    }
  };

  /** The next question, or the word that everything is there. */
  const advance = () => {
    s.question = null;
    const waiting = openItems(s);
    const photo = [...waiting.flatMap((i) => i.photos), ...(s.group?.photos ?? [])].find((k) =>
      photoOpen(s.photos[k]),
    );
    if (photo) {
      const { fault, reason } = s.photos[photo];
      s.question = { kind: "photo", photo };
      return say(`photo.${fault}`, reason ? { reason } : undefined, photo);
    }
    if (s.group) {
      const pieces = splitPieces(s.group.text, options);
      const pair = pieces.length === s.group.photos.length;
      s.question = { kind: pair ? "pair" : "group" };
      return say(pair ? "ask.pair" : "ask.group", { count: s.group.photos.length });
    }
    if (s.finishing !== "summary")
      for (const item of waiting) {
        const field = missingFields(item, options).find(
          // Without the metal there is nothing to choose a fineness from.
          (f) => !item.skipped.includes(f) && !(f === "fineness" && !item.values.metal),
        );
        if (field) return ask(item, field);
      }
    if (s.finishing) {
      s.messages = s.messages.filter((m) => !("summary" in m));
      return push({ from: "bot", summary: true });
    }
    if (waiting.length > 0) {
      const last = waiting.at(-1)!;
      const tip =
        !s.tipped && last.photos.length === 1 && missingFields(last, options).length === 0;
      if (tip) s.tipped = true;
      say(tip ? "nextTip" : "next", { count: waiting.length });
    }
  };

  const ask = (
    item: ChatItem,
    field: AskField,
    more: { numbers?: string[]; edit?: boolean } = {},
  ) => {
    s.question = { kind: "field", item: item.id, field, ...more };
    const several = openItems(s).length > 1;
    if (field === "photo" && asksByName(s, item))
      return say("ask.photoOf", { name: item.values.name });
    say(`ask.${field}`, undefined, several ? item.photos[0] : undefined);
  };

  const remove = (item: ChatItem) => {
    s.items = s.items.filter((i) => i !== item);
    s.messages = s.messages.filter((m) => !("card" in m && m.card === item.id));
    if (s.attachTo === item.id) s.attachTo = null;
  };

  const split = (photos: string[], texts: string[]) => {
    photos.forEach((key, i) => {
      const item = add([key]);
      if (texts[i]) tell(item, texts[i]);
      card(item);
    });
    if (texts.length) notes(s.items.at(-1)!, texts.join("\n"));
  };

  const together = (photos: string[], text: string) => {
    const item = add(photos);
    if (text) tell(item, text);
    card(item);
    if (text) notes(item, text);
  };

  const addPhotos = (item: ChatItem, keys: string[]) => {
    const room = MAX_IMAGES - item.photos.length;
    item.photos.push(...keys.slice(0, room));
    if (keys.length > room) say("tooManyPhotos", { max: MAX_IMAGES });
  };

  const finish = () => {
    settleConflict();
    if (openItems(s).length === 0) {
      s.question = null;
      return say("nothingYet", { kind: options.sellerKind });
    }
    s.finishing = "summary";
    advance();
  };

  const answerGroup = (one: boolean) => {
    const group = s.group!;
    s.group = null;
    if (one) together(group.photos, group.text);
    else {
      const pieces = splitPieces(group.text, options);
      split(group.photos, pieces.length === group.photos.length ? pieces : []);
    }
    advance();
  };

  /**
   * "585" alone, after the metal was left for later: the number stays with the piece and the metal is asked about, for
   * several metals may have it (#619).
   */
  const finenessOfNoMetal = (item: ChatItem, text: string): boolean => {
    const v = item.values;
    if (v.metal || v.material || v.kind === "FASHION" || options.sellerKind === "FASHION")
      return false;
    if (!options.finenesses.some((f) => finenessSaid(text, f.metal, options) === f.value))
      return false;
    item.said = `${item.said}\n${text}`.slice(-2000).trim();
    item.skipped = item.skipped.filter((f) => f !== "metal" && f !== "fineness");
    ask(item, "metal");
    return true;
  };

  /** A message about no open question: a change of the last piece, or a new piece. */
  const freeText = (raw: string) => {
    const { corrects, text } = correction(raw);
    const read = readMessage(text, options);
    const known = Object.keys(read).length > 0;
    const last = openItems(s).at(-1);
    if (!known) {
      if (last && finenessOfNoMetal(last, text)) return;
      const other = last && namesOtherKind(text, options);
      if (other) say(other === "FASHION" ? "onlyPrecious" : "onlyFashion");
      else say(last ? "unclear" : "help", { kind: options.sellerKind });
      return;
    }
    if (!last || (!corrects && isNewPiece(last, text, read))) return newPiece(last, text);
    tell(last, text, read);
    card(last);
    notes(last, text);
    if (corrected(last, text, read, corrects)) return;
    advance();
  };
  /** Another piece, or an amount that may be no price ("qutu 10 azn"): what is known is not replaced unasked. */
  const isNewPiece = (item: ChatItem, text: string, read: Partial<ChatValues>) => {
    const other = conflicts(item.values, read);
    return (
      other.length > 0 && (namesPiece(text) || (other.includes("price") && !statesPrice(text)))
    );
  };
  /**
   * "750, 5 q": a number that found no place is asked about when it may be another fineness of the piece, and any
   * number of a correction ("yox, 750, 5 q").
   */
  const corrected = (
    item: ChatItem,
    text: string,
    read: Partial<ChatValues>,
    corrects: boolean,
  ): boolean => {
    const left = looseNumbers(text, read, options).filter((n) => n !== finenessNumber(item));
    const fineness = finenessesOf(item.values.metal, options).some((f) =>
      left.includes(String(f.fineness)),
    );
    if (fineness && item.values.fineness) ask(item, "fineness", { edit: true });
    else if (corrects && left.length > 0) say("unclear");
    else return false;
    return true;
  };
  const finenessNumber = (item: ChatItem) =>
    String(options.finenesses.find((f) => f.value === item.values.fineness)?.fineness ?? "");
  /** The question got no answer, but the seller goes on: the text is a piece of its own, not lost. */
  const settleConflict = (): ChatItem | undefined => {
    const q = s.question;
    if (q?.kind !== "conflict") return undefined;
    s.question = null;
    together(q.photos ?? [], q.text);
    return s.items.at(-1);
  };
  const newPiece = (last: ChatItem | undefined, text: string, photos?: string[]) => {
    if (last) {
      s.question = { kind: "conflict", item: last.id, text, ...(photos && { photos }) };
      return say("ask.conflict", undefined, last.photos[0]);
    }
    together([], text);
    advance();
  };

  /** A typed answer to the open question. */
  const typed = (raw: string) => {
    const q = s.question;
    if (isDone(raw)) return finish();
    if (!q) return freeText(raw);
    switch (q.kind) {
      case "photo": {
        if (isKeep(raw)) return pick("keep");
        const item = s.items.find((i) => i.photos.includes(q.photo));
        const { corrects, text } = correction(raw);
        const read = readMessage(text, options);
        if (item && !corrects && isNewPiece(item, text, read)) return newPiece(item, text);
        if (!item || !tell(item, text, read)) return say("photo.choose");
        card(item);
        // The photo is asked about again after the answer.
        if (corrected(item, text, read, corrects)) return;
        return advance();
      }
      case "group":
      case "pair": {
        if (q.kind === "pair" && (isYes(raw) || isNo(raw))) return pick(isYes(raw) ? "yes" : "no");
        if (isSame(raw)) return answerGroup(true);
        if (isSeparate(raw)) return answerGroup(false);
        // The description came after the photos.
        const pieces = splitPieces(raw, options);
        if (pieces.length === s.group!.photos.length) {
          s.group!.text = raw;
          return advance();
        }
        if (pieces.length === 1 && Object.keys(readMessage(raw, options)).length > 1) {
          s.group!.text = raw;
          return answerGroup(true);
        }
        return say("ask.group", { count: s.group!.photos.length });
      }
      case "conflict":
        if (isFix(raw) || isYes(raw)) return pick("fix");
        if (isSeparate(raw) || isNo(raw)) return pick("new");
        return say("ask.conflict");
      case "remove":
        if (isYes(raw)) return pick("yes");
        if (isNo(raw)) return pick("no");
        return say("ask.remove");
      case "restore":
        if (isYes(raw)) return pick("yes");
        if (isNo(raw)) return pick("no");
        return say("ask.restore", { count: s.group?.photos.length ?? 0 });
      case "field":
        return typedField(q, raw);
    }
  };

  const typedField = (q: Extract<Question, { kind: "field" }>, raw: string) => {
    const item = itemOf(q.item);
    if (!item) return advance();
    if (isUnknown(raw) || isLater(raw)) return pick("later");
    const { corrects, text } = correction(raw);
    if (q.field !== "photo") {
      const answer = readAnswer(q.field, text, item.values, options);
      if (answer) {
        if (!corrects && !q.edit && isNewPiece(item, text, answer)) return newPiece(item, text);
        tell(item, text, answer);
        if (saysAll(text)) forAll(item, answer);
        card(item);
        notes(item, text);
        if (corrected(item, text, answer, corrects)) return;
        return advance();
      }
    }
    // Not the answer, but maybe something else about the piece ("qiyməti 450 azn").
    const read = readMessage(text, options);
    if (Object.keys(read).length > 0) {
      if (!corrects && isNewPiece(item, text, read)) return newPiece(item, text);
      tell(item, text, read);
      card(item);
      notes(item, text);
      if (corrected(item, text, read, corrects)) return;
      return advance();
    }
    if (item.skipped.includes("metal") && finenessOfNoMetal(item, text)) return;
    const numbers =
      q.field === "weight" || q.field === "price" ? looseNumbers(text, item.values, options) : [];
    s.question = { ...q, numbers };
    const other = namesOtherKind(text, options);
    if (other) say(other === "FASHION" ? "onlyPrecious" : "onlyFashion");
    say(`again.${q.field}`);
  };

  /** A button under the last message. */
  const pick = (value: string) => {
    const q = s.question;
    if (value === "done") return finish();
    if (value === "fill") {
      settleConflict();
      s.finishing = "fill";
      openItems(s).forEach((i) => (i.skipped = []));
      return advance();
    }
    if (!q) return;
    switch (q.kind) {
      case "photo":
        if (value === "keep" && s.photos[q.photo]) s.photos[q.photo].kept = true;
        if (value === "drop") {
          const item = s.items.find((i) => i.photos.includes(q.photo));
          if (item) {
            item.photos = item.photos.filter((k) => k !== q.photo);
            card(item);
          }
        }
        return advance();
      case "pair":
        if (value === "yes") return answerGroup(false);
        // The lines are not for these photos: then nothing of the text is used.
        s.group!.text = "";
        return advance();
      case "group":
        return answerGroup(value === "same");
      case "conflict": {
        const item = itemOf(q.item);
        s.question = null;
        const photos = q.photos ?? [];
        if (value === "new" || !item) together(photos, q.text);
        else {
          addPhotos(item, photos);
          const read = readMessage(q.text, options);
          tell(item, q.text, read);
          card(item);
          if (corrected(item, q.text, read, true)) return;
        }
        return advance();
      }
      case "remove": {
        const item = itemOf(q.item);
        if (value === "yes" && item) {
          remove(item);
          say("removed");
          if (openItems(s).length === 0) s.finishing = false;
        }
        return advance();
      }
      case "restore": {
        const group = s.group;
        s.group = null;
        if (value === "yes" && group) split(group.photos, []);
        if (openItems(s).length === 0) {
          s.question = null;
          return say("help", { kind: options.sellerKind });
        }
        return advance();
      }
      case "field": {
        const item = itemOf(q.item);
        if (!item) return advance();
        if (value === "later") {
          if (!item.skipped.includes(q.field)) item.skipped.push(q.field);
          return advance();
        }
        if (q.field === "photo") return;
        const read: Partial<ChatValues> =
          q.field === "metal"
            ? value === "FASHION"
              ? { kind: "FASHION" }
              : { metal: value as MetalType, kind: "PRECIOUS" }
            : q.field === "material"
              ? { material: value as FashionMaterial, kind: "FASHION" }
              : { [q.field]: value };
        put(item, read);
        item.skipped = item.skipped.filter((f) => f !== q.field);
        card(item);
        return advance();
      }
    }
  };

  switch (event.type) {
    case "start": {
      if (s.messages.length > 0) break;
      say("hello", { name: event.name, kind: options.sellerKind });
      const restore = event.restore ?? [];
      for (const r of restore) {
        if (r.noPhoto) continue;
        s.photos[r.key] = {
          key: r.key,
          draftId: r.draftId,
          upload: "sent",
          fault: null,
          kept: true,
        };
      }
      const written = restore.filter((r) => r.text);
      for (const r of written) {
        const item = add(r.noPhoto ? [] : [r.key]);
        if (r.noPhoto) item.noteId = r.draftId;
        tell(item, r.text!);
        // The first line of the kept text is the name the seller gave.
        if (r.name) item.values.name = r.name;
        card(item);
      }
      const bare = restore.filter((r) => !r.text && !r.noPhoto).map((r) => r.key);
      if (written.length > 0) {
        say("welcomeBack");
        advance();
      }
      if (bare.length > 0 && !s.question) {
        s.group = { photos: bare, text: "" };
        s.question = { kind: "restore" };
        say("ask.restore", { count: bare.length });
      }
      break;
    }
    case "send": {
      const text = cleanMessage(event.text);
      const keys = event.photos.map((p) => p.key);
      if (!text && keys.length === 0) break;
      for (const p of event.photos)
        s.photos[p.key] = { key: p.key, draftId: null, upload: "sending", fault: p.fault };
      push({ from: "me", ...(text && { text }), ...(keys.length > 0 && { photos: keys }) });
      if (keys.length === 0) {
        typed(text);
        break;
      }
      s.finishing = false;
      // An unanswered "one or several" question: the new photos join it.
      // The photo of a piece that was described just before: it belongs to that text.
      const described = settleConflict();
      const q = s.question;
      const target =
        s.attachTo ??
        (described && !text && described.photos.length === 0 ? described.id : null) ??
        (q?.kind === "field" && q.field === "photo" ? q.item : null);
      const item = target ? itemOf(target) : undefined;
      s.attachTo = null;
      if (item && !item.sent) {
        const said = correction(text);
        const read = readMessage(said.text, options);
        if (text && !said.corrects && isNewPiece(item, said.text, read)) {
          newPiece(item, said.text, keys);
          break;
        }
        addPhotos(item, keys);
        if (text) tell(item, said.text, read);
        card(item);
        if (text && corrected(item, said.text, read, said.corrects)) break;
      } else if (q?.kind === "restore" || s.group) {
        // Asked already: those photos keep their question, these are one piece each.
        split(keys, []);
      } else {
        const pieces = splitPieces(text, options);
        if (keys.length === 1)
          together(keys, pieces[0] === text || pieces.length === 1 ? text : "");
        else if (text && pieces.length === 1) together(keys, text);
        else {
          s.group = { photos: keys, text: pieces.length === keys.length ? text : "" };
          if (pieces.length > 1 && pieces.length !== keys.length) say("linesMismatch");
        }
        if (keys.length === 1 && pieces.length > 1) say("linesMismatch");
      }
      advance();
      break;
    }
    case "uploading":
      if (s.photos[event.key]) s.photos[event.key].upload = "sending";
      break;
    case "uploaded":
      if (s.photos[event.key])
        Object.assign(s.photos[event.key], { upload: "sent", draftId: event.draftId });
      break;
    case "uploadFailed":
      if (s.photos[event.key]) s.photos[event.key].upload = "failed";
      break;
    case "noteMoved":
      delete itemOf(event.item)?.noteId;
      break;
    case "pick":
      push({ from: "me", text: event.label });
      pick(event.value);
      break;
    case "retake": {
      const { key, fault } = event.photo;
      s.photos[key] = { key, draftId: null, upload: "sending", fault };
      push({ from: "me", photos: [key] });
      const swap = (keys: string[]) => keys.map((k) => (k === event.key ? key : k));
      for (const item of s.items) {
        if (!item.photos.includes(event.key)) continue;
        item.photos = swap(item.photos);
        card(item);
      }
      if (s.group) s.group.photos = swap(s.group.photos);
      if (s.question?.kind === "conflict" && s.question.photos) {
        // Still the same open question, now about the new photo.
        s.question.photos = swap(s.question.photos);
        delete s.photos[event.key];
        break;
      }
      delete s.photos[event.key];
      advance();
      break;
    }
    case "edit": {
      const item = itemOf(event.item);
      if (!item || item.sent) break;
      settleConflict();
      ask(item, event.field, { edit: true });
      break;
    }
    case "morePhotos":
      s.attachTo = event.item;
      break;
    case "remove": {
      const item = itemOf(event.item);
      if (!item || item.sent) break;
      settleConflict();
      s.question = { kind: "remove", item: item.id };
      say("ask.remove", undefined, item.photos[0]);
      break;
    }
    case "done":
      if (event.label) push({ from: "me", text: event.label });
      finish();
      break;
    case "tried": {
      const item = itemOf(event.item);
      if (item) {
        item.tried = true;
        delete item.error;
      }
      break;
    }
    case "saved": {
      const item = itemOf(event.item);
      if (item) Object.assign(item, { sent: true, productId: event.productId, error: undefined });
      break;
    }
    case "notSaved": {
      const item = itemOf(event.item);
      if (!item) break;
      item.error = event.error;
      if (event.gone)
        Object.assign(item, { productId: undefined, createKey: env.newId(), tried: false });
      if (event.productId) item.productId = event.productId;
      for (const key of item.photos) {
        const photo = s.photos[key];
        if (!photo?.draftId) continue;
        const formId = `draft${photo.draftId}`;
        if (event.attached?.[formId]) photo.imageId = event.attached[formId];
        if (event.refused?.[formId])
          Object.assign(photo, { fault: "refused", reason: event.refused[formId], kept: false });
      }
      break;
    }
    case "sentAll": {
      settleConflict();
      const left = openItems(s).length;
      s.finishing = event.count === 0 && left > 0 ? "summary" : false;
      s.messages = s.messages.filter((m) => !("summary" in m));
      s.question = null;
      // The video notice has to be seen, so it is the last thing said; "Done" shows the unfinished pieces again.
      if (event.count > 0)
        push({ from: "bot", closing: { count: event.count, documents: event.documents, left } });
      else if (left > 0) advance();
      break;
    }
    case "news": {
      const last = s.messages.findLast((m) => "news" in m);
      if (last && "news" in last && JSON.stringify(last.news) === JSON.stringify(event.news)) break;
      push({ from: "bot", news: event.news });
      // The open question stays the last thing said.
      const stopped = s.messages.findLastIndex((m) => "resume" in m);
      const paused = stopped > s.messages.findLastIndex((m) => m.from === "me");
      if (s.question && !paused) {
        const at = s.messages.findLastIndex((m) => "say" in m);
        const [asked] = at >= 0 ? s.messages.splice(at, 1) : [];
        if (asked) s.messages.push({ ...asked, at: env.now() });
      }
      break;
    }
    case "resume": {
      const stop = stopOf(s, options);
      if (!stop) break;
      const last = s.messages.findLast((m) => "resume" in m);
      if (last && "resume" in last) {
        if (JSON.stringify(last.resume) === JSON.stringify(stop) && s.messages.at(-1) === last)
          break;
        s.messages = s.messages.filter((m) => m !== last);
      }
      push({ from: "bot", resume: stop });
      break;
    }
    case "goOn": {
      push({ from: "me", text: event.label });
      const line = questionLine(s);
      if (line) {
        say(line.say, line.params, line.photo);
        break;
      }
      if (openItems(s).length === 0 && !s.group) {
        say("help", { kind: options.sellerKind });
        break;
      }
      s.finishing = "fill";
      openItems(s).forEach((i) => (i.skipped = []));
      advance();
      break;
    }
    case "settle": {
      settleConflict();
      const group = s.group;
      s.group = null;
      if (group) split(group.photos, []);
      s.question = null;
      break;
    }
    case "say":
      say(event.say, event.params);
      break;
  }
  return s;
}
