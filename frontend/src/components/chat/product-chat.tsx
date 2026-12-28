"use client";

import { Check, CheckCheck, Clock, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import {
  isComplete,
  openItems,
  type AskField,
  type CatalogNews,
  type ChatEvent,
  type ChatItem,
  type Message,
  type RestoredDraft,
} from "@/lib/merchant/chat/machine";
import { useSession } from "@/lib/auth/client";
import { bakuDay } from "@/lib/merchant/chat/day";
import { onForget, onLeave, timesForgotten } from "@/lib/merchant/chat/forget";
import { toDraftText, toProductInput } from "@/lib/merchant/chat/product";
import { readChat } from "@/lib/merchant/chat/remote";
import {
  CLOSED,
  EMPTY,
  NOTHING_OLDER,
  openChat,
  type ChatSession,
} from "@/lib/merchant/chat/session";
import { categoriesFor, finenessesOf, type ChatOptions } from "@/lib/merchant/chat/understand";
import { act, localPhotos, upload } from "@/lib/merchant/chat/uploads";
import { sendJson } from "@/lib/merchant/client";
import type { PartialSave } from "@/lib/merchant/draft";
import { MATERIAL_GROUPS, type MaterialGroup, type VideoSharing } from "@/types/merchant";
import { Closing, News, type ChatMedia, type ReturnedProduct } from "./after-sending";
import { Composer, MAX_AT_ONCE, PHOTO_ACCEPT, readPhotos, type PickedPhoto } from "./composer";
import { Skeleton } from "@/components/ui/skeleton";
import { Bubble, ChatFrame, Chips, Typing, type ChipOption } from "./frame";
import { byDay, KeptMessages, StopCard } from "./history";
import { ItemCard, MessagePhotos, PhotoThumb } from "./item-card";
import { ProductsAside } from "./products-aside";
import { Summary } from "./summary";
import { useErrorText } from "./use-error-text";

/** Chips that open a group of materials or go back to the groups; no answer of the seller. */
const GROUP = "group:";
const ALL_GROUPS = `${GROUP}all`;

export type ProductChatProps = {
  store: { id: number; name: string; note: string | null; videoSharing: VideoSharing | null };
  /** A store of precious metals that has not sent a document yet. */
  documentsNeeded: boolean;
  options: ChatOptions;
  /** Null when they could not be read. */
  drafts: RestoredDraft[] | null;
  /** Private 15-minute links by draft id. */
  draftUrls: Record<number, string>;
  news: CatalogNews | null;
  returned: ReturnedProduct[];
  shareUrl: string | null;
  media: ChatMedia;
};

/** Sessions stay while the site is open, so an upload goes on when the seller looks at another page. */
const sessions = new Map<number, ChatSession>();
const opening = new Set<number>();
const opened = new Set<() => void>();
onForget(() => {
  sessions.forEach((s) => s.close());
  sessions.clear();
  opening.clear();
});
onLeave(() => ({
  stores: [...sessions.keys()],
  sent: Promise.all([...sessions.values()].map((s) => s.flush())),
}));

/** Reads the chat of the server and opens it; without a connection the one of this browser. */
async function begin({ store, options, drafts }: ProductChatProps, times: number) {
  if (sessions.has(store.id) || opening.has(store.id)) return;
  opening.add(store.id);
  const remote = await readChat();
  if (timesForgotten() !== times) return;
  opening.delete(store.id);
  sessions.set(store.id, openChat(store.id, store.name, options, drafts, remote));
  opened.forEach((cb) => cb());
}
const onOpened = (cb: () => void) => {
  opened.add(cb);
  return () => opened.delete(cb);
};
/** Back after longer than this: another device may have written. */
const AWAY_MS = 60_000;
const POLL_MS = 45_000;
const TYPING_MS = 450;

const ERROR_LOGIN = "sessionExpired";

/**
 * The chat of the seller who is signed in. A hidden page keeps its state and what the server sent for it, so after a
 * sign-out it would open the chat again and write it back to the browser (#625): it stays empty until the page was read
 * again for whoever signs in next.
 */
export function ProductChat(props: ProductChatProps) {
  const t = useTranslations("Chat");
  const session = useSession();
  const forgotten = useSyncExternalStore(onForget, timesForgotten, () => 0);
  const [page, setPage] = useState({ store: props.store, forgotten });
  const signedOut = forgotten > 0 && session.status === "ready" && !session.session;
  // An answer that was on its way when the seller signed out is not for the next one either.
  if (page.store !== props.store)
    setPage({ store: props.store, forgotten: signedOut ? -1 : forgotten });
  const fresh = page.store === props.store && page.forgotten === forgotten && !signedOut;
  const ready = useSyncExternalStore(
    onOpened,
    () => sessions.has(props.store.id),
    () => false,
  );
  // The first props open the chat; later ones only bring news.
  const start = useEffectEvent(() => void begin(props, forgotten));
  useEffect(() => {
    if (fresh && !ready) start();
  }, [fresh, ready]);
  if (fresh && ready) return <OpenChat key={forgotten} {...props} times={forgotten} />;
  return (
    <ChatFrame
      title={t("title")}
      backHref="/merchant"
      backLabel={t("back")}
      logLabel={t("log")}
      asideLabel={t("aside.title")}
      aside={<Skeleton className="h-14 w-full" />}
    >
      {!fresh && <ReadAgain />}
      <Skeleton className="h-20 w-3/4 rounded-2xl" />
    </ChatFrame>
  );
}

/** Effects run only while the page is in sight: a chat that was closed by a sign-out is read from the server again. */
function ReadAgain() {
  const router = useRouter();
  useEffect(() => router.refresh(), [router]);
  return null;
}

function OpenChat(props: ProductChatProps & { times: number }) {
  const { times, store, options, draftUrls, news, returned, shareUrl, media } = props;
  const t = useTranslations("Chat");
  const tm = useTranslations("Product.metal");
  const tp = useTranslations("Product");
  const errorText = useErrorText();
  const router = useRouter();

  const session = useMemo(() => {
    // React may render this alone while the page is hidden, before ProductChat learns of the sign-out.
    const open = () => (timesForgotten() === times && sessions.get(store.id)) || CLOSED;
    return {
      open,
      get: () => open().get(),
      older: () => open().older(),
      subscribe: (cb: () => void) => open().subscribe(cb),
    };
  }, [store.id, times]);
  const state = useSyncExternalStore(session.subscribe, session.get, () => EMPTY);
  const older = useSyncExternalStore(session.subscribe, session.older, () => NOTHING_OLDER);
  // The seller may have changed what the store sells in its profile since the chat opened.
  useEffect(() => session.open().setOptions(options), [session, options]);

  // A closed tab says nothing on a phone: what is not saved yet goes when the page leaves the screen.
  useEffect(() => {
    const chat = session.open();
    let left = 0;
    const onHide = () => void chat.flush(true);
    const onVisible = () => {
      if (document.visibilityState === "hidden") {
        left = Date.now();
        onHide();
      } else if (left && Date.now() - left > AWAY_MS) void chat.resume();
    };
    const onOnline = () => void chat.flush();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("online", onOnline);
    };
  }, [session]);
  // Another page of the site was open meanwhile.
  const seen = useRef(0);
  useEffect(() => {
    if (seen.current && Date.now() - seen.current > AWAY_MS) void session.open().resume();
    return () => {
      seen.current = Date.now();
    };
  }, [session]);

  const [typing, setTyping] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [sharing, setSharing] = useState(store.videoSharing);
  const [problem, setProblem] = useState("");
  /** The group of materials opened for the piece that is asked about. */
  const [materialGroup, setMaterialGroup] = useState<{ item: string; group: MaterialGroup } | null>(
    null,
  );
  const [warnStorage, setWarnStorage] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  /** What the next picked photos are for. */
  const target = useRef<{ retake: string } | { item: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const urlOf = (key: string) => {
    const draftId = state.photos[key]?.draftId;
    return localPhotos.get(key)?.url ?? (draftId ? draftUrls[draftId] : undefined);
  };

  /** Something the seller did: the answer comes after a short pause, like a person's. */
  function run(event: ChatEvent) {
    setProblem("");
    act(session.open(), event);
    setWarnStorage(!session.open().kept());
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setTyping(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setTyping(false), TYPING_MS);
  }

  /** A tapped button goes away: the focus moves to the messages instead of getting lost. */
  function tap(event: ChatEvent) {
    run(event);
    document.querySelector<HTMLElement>("[role=log]")?.focus({ preventScroll: true });
  }

  function keepFiles(photos: PickedPhoto[]) {
    for (const p of photos) localPhotos.set(p.key, { blob: p.blob, url: p.url, kind: p.kind });
  }
  const start = (keys: string[]) => upload(session.open(), keys, setProblem);

  function send(text: string, photos: PickedPhoto[]) {
    keepFiles(photos);
    run({ type: "send", text, photos: photos.map(({ key, fault }) => ({ key, fault })) });
    start(photos.map((p) => p.key));
  }

  function choose(next: NonNullable<typeof target.current>) {
    target.current = next;
    if (!picker.current) return;
    picker.current.multiple = "item" in next;
    picker.current.click();
  }

  async function picked(list: FileList | null) {
    const goal = target.current;
    const files = [...(list ?? [])].slice(0, MAX_AT_ONCE);
    if (!goal || files.length === 0) return;
    const photos: PickedPhoto[] = [];
    await readPhotos(files, "PHOTO", (p) => {
      if (p) photos.push(p);
    });
    setProblem("");
    if (photos.length < files.length)
      setProblem(t("input.unreadable", { count: files.length - photos.length }));
    if (photos.length === 0) return;
    if ("item" in goal) {
      session.open().dispatch({ type: "morePhotos", item: goal.item });
      send("", photos);
      return;
    }
    keepFiles(photos);
    const [photo] = photos;
    run({ type: "retake", key: goal.retake, photo: { key: photo.key, fault: photo.fault } });
    start([photo.key]);
  }

  // The values go to the photo's private draft as well, so another phone or the form can go on with them.
  const savedText = useRef(new Map<number, string>());
  useEffect(() => {
    const later = setTimeout(() => {
      for (const item of openItems(state)) {
        const photoId = state.photos[item.photos[0]]?.draftId;
        const draftId = photoId ?? item.noteId;
        const text = toDraftText(item.values, options);
        if (!draftId || item.productId || !text || savedText.current.get(draftId) === text)
          continue;
        savedText.current.set(draftId, text);
        void sendJson("PUT", `/api/merchant/drafts/${draftId}/text`, {
          text,
          // The photo that was asked for takes the place of the draft without one (#662).
          ...(photoId && item.noteId && { noteId: item.noteId }),
        }).then((r) => {
          if (!r.ok) return void savedText.current.delete(draftId);
          // The photo that was asked for is there and has the values.
          if (photoId && item.noteId) act(session.open(), { type: "noteMoved", item: item.id });
        });
      }
    }, 800);
    return () => clearTimeout(later);
  }, [state, options]);

  // News of the review: when the page opens and while something waits.
  const newsKey = JSON.stringify(news);
  useEffect(() => {
    if (!news) return;
    // The closing text said already that the products are being reviewed.
    const closed = session.get().messages.some((m) => "closing" in m);
    if (news.state === "waiting" && closed) return;
    session.open().dispatch({ type: "news", news });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newsKey, session]);
  const sentSome = state.items.some((i) => i.sent);
  const waiting = sentSome || (news !== null && news.waiting > 0);
  useEffect(() => {
    if (!waiting) return;
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, POLL_MS);
    return () => clearInterval(poll);
  }, [waiting, router]);

  async function submit(notPrecious: boolean) {
    const chat = session.open();
    const ready = openItems(chat.get()).filter((i) => isComplete(chat.get(), i, options));
    setProblem("");
    setProgress({ done: 0, total: ready.length });
    const sent: ChatItem[] = [];
    let stop = "";
    for (const [i, item] of ready.entries()) {
      setProgress({ done: i, total: ready.length });
      const product = toProductInput(item, chat.get().photos, notPrecious, options);
      const retry = item.tried === true;
      chat.dispatch({ type: "tried", item: item.id });
      const result = item.productId
        ? await sendJson<{ id: number }>("PUT", `/api/merchant/products/${item.productId}`, {
            intent: "REVIEW",
            product,
          })
        : await sendJson<{ id: number }>("POST", "/api/merchant/products", {
            intent: "REVIEW",
            product,
            idempotencyKey: item.createKey,
            retry,
          });
      if (result.ok) {
        act(chat, { type: "saved", item: item.id, productId: result.data.id });
        sent.push({ ...item, productId: result.data.id });
        continue;
      }
      const partial = (result.data ?? {}) as PartialSave & { refused?: Record<string, string> };
      const error = result.errors.images ?? result.errors.form ?? Object.values(result.errors)[0];
      chat.dispatch({
        type: "notSaved",
        item: item.id,
        error: error ?? "server",
        productId: partial.productId,
        attached: partial.attached,
        refused: partial.refused,
        gone: result.status === 404 && Boolean(item.productId),
      });
      // Nothing after these would get through either.
      if ([0, 401, 429, 503].includes(result.status)) {
        stop = error ?? "server";
        break;
      }
    }
    const precious = sent.some((i) => i.values.metal !== "");
    chat.dispatch({
      type: "sentAll",
      count: sent.length,
      documents: precious && props.documentsNeeded,
    });
    setProgress(null);
    if (stop) setProblem(stop);
    if (sent.length === 0) return;
    if (media.studio)
      for (const item of sent)
        void sendJson("POST", `/api/merchant/products/${item.productId}/studio-look`, {});
    router.refresh();
  }

  function chips(): ChipOption[] {
    const q = state.question;
    if (!q) return [];
    const o = (value: string, label: string, quiet = false): ChipOption => ({
      value,
      label,
      quiet,
    });
    switch (q.kind) {
      case "photo": {
        const item = state.items.find((i) => i.photos.includes(q.photo));
        const refused = state.photos[q.photo]?.fault === "refused";
        return [
          o("retake", t("chip.retake")),
          ...(refused ? [] : [o("keep", t("chip.keep"))]),
          ...(refused && item && item.photos.length > 1 ? [o("drop", t("chip.drop"))] : []),
        ];
      }
      case "group":
        return [o("same", t("chip.same")), o("separate", t("chip.separate"))];
      case "pair":
        return [o("yes", t("chip.pairYes")), o("no", t("chip.no"))];
      case "conflict":
        return [o("fix", t("chip.fix")), o("new", t("chip.new"))];
      case "remove":
      case "restore":
        return [o("yes", t("chip.yes")), o("no", t("chip.no"))];
      case "field": {
        const item = state.items.find((i) => i.id === q.item);
        if (!item) return [];
        return [...fieldChips(q.field, item, q.numbers), o("later", t("chip.later"), true)];
      }
    }
  }

  function fieldChips(field: AskField, item: ChatItem, numbers: string[] = []): ChipOption[] {
    const v = item.values;
    switch (field) {
      case "photo":
        return [{ value: "photo", label: t("chip.choose") }];
      case "category":
        return categoriesFor(item.said, options);
      case "metal":
        return [
          ...(["GOLD", "SILVER", "PLATINUM", "PALLADIUM"] as const)
            .filter((m) => finenessesOf(m, options).length > 0)
            .map((m) => ({ value: m as string, label: tm(m) })),
          ...(options.sellerKind === "MIXED"
            ? [{ value: "FASHION", label: t("fashionKind") }]
            : []),
        ];
      case "material": {
        // About 50 of them (#640): a group first, then its materials. A name can always be written instead.
        const opened = MATERIAL_GROUPS.find(
          (g) => g.group === (materialGroup?.item === item.id ? materialGroup.group : null),
        );
        const of = (materials: readonly string[]) =>
          options.materials.filter((m) => materials.includes(m.value));
        if (opened)
          return [
            ...of(opened.materials),
            { value: ALL_GROUPS, label: tp("materialGroups"), quiet: true },
          ];
        return MATERIAL_GROUPS.flatMap((g) =>
          g.materials.length === 1
            ? of(g.materials)
            : [{ value: `${GROUP}${g.group}`, label: tp(`materialGroup.${g.group}`) }],
        );
      }
      case "fineness":
        return finenessesOf(v.metal, options);
      case "weight":
      case "price":
        return numbers.map((n) => ({ value: n, label: n }));
      case "name": {
        const piece = `piece.${v.category}`;
        if (!t.has(piece as never)) return [];
        const material = v.metal
          ? `${tm(v.metal).toLocaleLowerCase()} ${options.finenesses.find((f) => f.value === v.fineness)?.fineness ?? ""}`.trim()
          : (options.materials.find((m) => m.value === v.material)?.label.toLocaleLowerCase() ??
            "");
        const name = material
          ? t("nameOf", { piece: t(piece as never), material })
          : t(piece as never);
        return name.length >= 3 ? [{ value: name, label: name }] : [];
      }
    }
  }

  function pick(o: ChipOption) {
    const q = state.question;
    if (q?.kind === "field" && q.field === "material" && o.value.startsWith(GROUP)) {
      const group = MATERIAL_GROUPS.find((g) => `${GROUP}${g.group}` === o.value)?.group;
      return setMaterialGroup(group ? { item: q.item, group } : null);
    }
    if (q?.kind === "photo" && o.value === "retake") return choose({ retake: q.photo });
    if (q?.kind === "field" && q.field === "photo" && o.value === "photo")
      return choose({ item: q.item });
    tap({ type: "pick", value: o.value, label: o.label });
  }

  // While the bot "types", everything it said since the seller's last message waits.
  const lastMine = state.messages.findLastIndex((m) => m.from === "me");
  const shown = typing ? state.messages.slice(0, lastMine + 1) : state.messages;
  // After "this is where we stopped" one button goes on; the answers to the question wait for it.
  const paused = state.messages.findLastIndex((m) => "resume" in m) > lastMine;
  const withDays =
    older.more ||
    older.messages.length > 0 ||
    new Set(state.messages.map((m) => bakuDay(m.at))).size > 1;
  const lastNews = state.messages.findLast((m) => "news" in m)?.id;

  const body = (m: Message, index: number) => {
    if (m.from === "me") {
      const photos = m.photos ?? [];
      const states = photos.map((k) => state.photos[k]?.upload);
      const Icon = states.includes("failed")
        ? TriangleAlert
        : states.includes("sending")
          ? Clock
          : photos.length > 0
            ? CheckCheck
            : Check;
      const key = states.includes("failed")
        ? "failed"
        : states.includes("sending")
          ? "sending"
          : "sent";
      return (
        <Bubble
          key={m.id}
          mine
          who={t("you")}
          at={m.at}
          state={
            <>
              <Icon aria-hidden className="size-3.5" />
              <span className="sr-only">{t(`photo.${key}`)}</span>
            </>
          }
        >
          {photos.length > 0 && (
            <MessagePhotos
              keys={photos}
              state={state}
              urlOf={urlOf}
              hasFile={(k) => localPhotos.has(k)}
              onRetry={(k) => (localPhotos.has(k) ? start([k]) : choose({ retake: k }))}
            />
          )}
          {/* Plain text: React escapes it, nothing the seller writes becomes markup. */}
          {m.text && <p className="break-words whitespace-pre-wrap">{m.text}</p>}
        </Bubble>
      );
    }
    if ("card" in m) {
      const item = state.items.find((i) => i.id === m.card);
      return (
        item && (
          <Bubble key={m.id} who={t("bot")} wide>
            <ItemCard
              item={item}
              state={state}
              options={options}
              urlOf={urlOf}
              locked={progress !== null}
              onEdit={(field) => tap({ type: "edit", item: item.id, field })}
              onRemove={() => tap({ type: "remove", item: item.id })}
              onAddPhoto={() => choose({ item: item.id })}
            />
          </Bubble>
        )
      );
    }
    if ("summary" in m)
      return (
        <Bubble key={m.id} who={t("bot")} wide>
          <Summary
            state={state}
            options={options}
            urlOf={urlOf}
            progress={progress}
            onSend={(tick) => void submit(tick)}
            onFill={() => tap({ type: "pick", value: "fill", label: t("summary.fill") })}
          />
        </Bubble>
      );
    if ("closing" in m)
      return (
        <Bubble key={m.id} who={t("bot")} at={m.at} wide>
          <Closing
            {...m.closing}
            media={media}
            productIds={state.items.flatMap((i) => (i.sent && i.productId ? i.productId : []))}
            sharing={sharing}
            onSharing={setSharing}
          />
        </Bubble>
      );
    if ("resume" in m)
      return (
        <Bubble key={m.id} who={t("bot")} wide>
          <StopCard
            stop={m.resume}
            onGoOn={paused ? () => tap({ type: "goOn", label: t("stop.goOn") }) : undefined}
          />
        </Bubble>
      );
    if ("news" in m)
      return (
        <Bubble key={m.id} who={t("bot")} at={m.at} wide>
          <News
            news={m.news}
            latest={m.id === lastNews}
            storeName={store.name}
            shareUrl={shareUrl}
            returned={returned}
            storeNote={store.note}
          />
        </Bubble>
      );
    return (
      <Bubble key={m.id} who={t("bot")} at={m.at}>
        {m.photo && index === shown.length - 1 && urlOf(m.photo) && (
          <PhotoThumb url={urlOf(m.photo)} alt="" className="my-1 size-20" />
        )}
        <p>{t(`say.${m.say}` as never, m.params as never)}</p>
      </Bubble>
    );
  };

  const last = state.messages.at(-1);
  const summaryShown = Boolean(last && "summary" in last);
  return (
    <ChatFrame
      title={t("title")}
      backHref="/merchant"
      backLabel={t("back")}
      logLabel={t("log")}
      asideLabel={t("aside.title")}
      aside={<ProductsAside state={state} options={options} urlOf={urlOf} />}
      topKey={older.messages[0]?.id}
      scrollKey={`${last?.id}:${typing}:${state.question ? "q" : ""}:${problem}`}
      actions={
        <>
          <Link
            href="/merchant/products/new"
            className={buttonVariants({ variant: "ghost", className: "h-11 px-3" })}
          >
            {t("form")}
          </Link>
          <Button
            type="button"
            variant="gold"
            disabled={progress !== null || summaryShown || openItems(state).length === 0}
            onClick={() => tap({ type: "done", label: t("done") })}
            className="h-11 px-4 text-[0.9375rem]"
          >
            {t("done")}
          </Button>
        </>
      }
      composer={
        <Composer
          onSend={send}
          busy={progress !== null}
          captionHint={t(
            options.sellerKind === "FASHION" ? "input.captionFashion" : "input.caption",
          )}
        />
      }
    >
      <p className="mx-auto max-w-prose pb-1 text-center text-xs text-muted-foreground">
        {t("readBy")}{" "}
        <Link
          href="/legal/privacy"
          className="inline-flex min-h-11 items-center underline underline-offset-2"
        >
          {t("privacy")}
        </Link>
      </p>
      {(older.more || older.failed) && (
        <Button
          type="button"
          variant="ghost"
          disabled={older.loading}
          onClick={() => {
            void session.open().loadOlder();
            // The button may go away: the focus stays in the messages.
            document.querySelector<HTMLElement>("[role=log]")?.focus({ preventScroll: true });
          }}
          className="h-11 self-center text-muted-foreground"
        >
          {older.loading ? t("older.loading") : t("older.show")}
        </Button>
      )}
      {older.failed && (
        <p role="alert" className="text-center text-sm">
          {t("older.failed")}
        </p>
      )}
      {older.messages.length > 0 && (
        // Not read aloud by itself: only new messages are news.
        <div aria-live="off" className="flex flex-col gap-2">
          <KeptMessages messages={older.messages} options={options} urlOf={urlOf} mine={t("you")} />
        </div>
      )}
      {withDays ? byDay(shown, body) : shown.map(body)}
      {typing ? (
        <Typing label={t("typing")} />
      ) : (
        !paused && <Chips label={t("log")} options={chips()} onPick={pick} />
      )}
      {(problem || warnStorage) && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-card p-3 text-sm"
        >
          <p className={problem ? "text-destructive" : undefined}>
            {problem === ERROR_LOGIN
              ? t("error.session")
              : problem
                ? errorText(problem)
                : t("error.storage")}
          </p>
          {problem === ERROR_LOGIN && (
            <Link
              href="/login?next=/merchant/chat"
              className={buttonVariants({ variant: "outline", className: "h-11 self-start" })}
            >
              {t("error.login")}
            </Link>
          )}
        </div>
      )}
      <input
        ref={picker}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        data-testid="chat-picker"
        onChange={(e) => {
          void picked(e.target.files);
          e.target.value = "";
        }}
      />
    </ChatFrame>
  );
}
