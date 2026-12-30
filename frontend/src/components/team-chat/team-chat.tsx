"use client";

import { Check, Clock, Gem, RotateCw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Composer } from "@/components/chat/composer";
import { ChatFrame } from "@/components/chat/frame";
import { byDay } from "@/components/chat/history";
import { useErrorText } from "@/components/chat/use-error-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/routing";
import { sendJson } from "@/lib/merchant/client";
import { MARKER, merge, seenUpTo, stoppedAt, TEXT_MAX } from "@/lib/team-chat/messages";
import type { TeamChat as Chat, TeamMessage } from "@/types/team-chat";
import { TeamBubble } from "./team-bubble";

const API = "/api/team-chat";
/** An open chat asks this often; one in a hidden tab does not. */
const EVERY = 15_000;

type Product = NonNullable<TeamMessage["product"]>;
type Outgoing = { id: string; at: string; text: string; product: Product | null; failed?: boolean };

async function read(path: string): Promise<{ chat: Chat } | { error: string }> {
  try {
    const res = await fetch(`${API}${path}`, { cache: "no-store" });
    const body = (await res.json()) as Chat & { errors?: Record<string, string> };
    return res.ok ? { chat: body } : { error: body.errors?.form ?? "server" };
  } catch {
    return { error: "network" };
  }
}

/** The own conversation with the Jeparla team (#641), for customers, guests and stores. */
export function TeamChat({ backHref, product }: { backHref: string; product?: Product | null }) {
  const t = useTranslations("TeamChat");
  const errorText = useErrorText();
  const [chat, setChat] = useState<Chat | null>(null);
  const [error, setError] = useState("");
  /** Where it stopped when the page was opened: it stays above what is written now. */
  const [stop, setStop] = useState<{ at: number; card: ReturnType<typeof stoppedAt> } | null>(null);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [about, setAbout] = useState(product ?? null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sentNow, setSentNow] = useState(false);
  const [guestUnread, setGuestUnread] = useState<number | null>(null);
  const seen = useRef(0);

  const take = useCallback((next: Chat, where: "end" | "top" = "end") => {
    setChat((now) => ({
      ...next,
      messages: merge(now?.messages ?? [], next.messages),
      // Only a page from above knows whether there is more above it.
      hasOlder: now && where === "end" ? now.hasOlder : next.hasOlder,
    }));
  }, []);

  const open = useCallback(async () => {
    setError("");
    const result = await read("");
    if ("error" in result) return setError(result.error);
    const { chat: found } = result;
    if (found.messages.length > 0) {
      localStorage.setItem(MARKER, "1");
      setStop({ at: found.messages.at(-1)!.seq, card: stoppedAt(found.messages) });
    }
    setGuestUnread(found.guestUnread ?? null);
    setChat(found);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the conversation is read once, after the first paint
    void open();
  }, [open]);

  const last = chat?.messages.at(-1)?.seq ?? 0;
  useEffect(() => {
    if (last === 0) return;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      const result = await read(`/new?after=${last}`);
      if ("chat" in result && result.chat.messages.length > 0) take(result.chat);
    };
    const timer = setInterval(ask, EVERY);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [last, take]);

  // An answer counts as read when it is on a visible screen.
  const shown = chat && chat.unread > 0 ? seenUpTo(chat.messages, chat.unread) : 0;
  useEffect(() => {
    if (shown <= seen.current) return;
    const tell = () => {
      if (document.visibilityState !== "visible" || shown <= seen.current) return;
      seen.current = shown;
      void sendJson("POST", `${API}/read`, { seq: shown });
    };
    tell();
    document.addEventListener("visibilitychange", tell);
    return () => document.removeEventListener("visibilitychange", tell);
  }, [shown]);

  async function send(message: Outgoing) {
    setOutgoing((all) => [
      ...all.filter((m) => m.id !== message.id),
      { ...message, failed: false },
    ]);
    const result = await sendJson<Chat>("POST", `${API}/messages`, {
      id: message.id,
      text: message.text,
      product: message.product?.slug ?? null,
    });
    if (!result.ok) {
      setOutgoing((all) => all.map((m) => (m.id === message.id ? { ...m, failed: true } : m)));
      setError(result.errors.text ?? result.errors.form ?? "server");
      return;
    }
    setError("");
    setOutgoing((all) => all.filter((m) => m.id !== message.id));
    localStorage.setItem(MARKER, "1");
    take(result.data);
    setSentNow(true);
  }

  async function older() {
    const first = chat?.messages[0]?.seq;
    if (!first) return;
    setLoadingOlder(true);
    const result = await read(`/older?before=${first}`);
    setLoadingOlder(false);
    if ("error" in result) return setError(result.error);
    take(result.chat, "top");
  }

  const starting = chat !== null && chat.writer === "GUEST" && chat.messages.length === 0;
  const waits = chat?.messages.at(-1)?.from === "WRITER" && outgoing.length === 0;

  return (
    <ChatFrame
      title={t("title")}
      backHref={backHref}
      backLabel={t("back")}
      logLabel={t("log")}
      scrollKey={`${last}-${outgoing.length}-${error}-${sentNow}`}
      topKey={chat?.messages[0]?.seq ?? 0}
      composer={
        chat &&
        !starting && (
          <div className="flex flex-col gap-2">
            <About product={about} onRemove={() => setAbout(null)} />
            <Composer
              photos={false}
              onSend={(text) => {
                void send({
                  id: crypto.randomUUID(),
                  at: new Date().toISOString(),
                  text: text.trim(),
                  product: about,
                });
                setAbout(null);
              }}
            />
          </div>
        )
      }
    >
      <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
        {t("intro")}
      </p>
      {guestUnread !== null && (
        <p className="rounded-lg border border-gold/70 bg-card px-4 py-3 text-sm">
          {t("guestToo", { count: guestUnread })}
        </p>
      )}
      {chat?.hasOlder && (
        <Button
          type="button"
          variant="outline"
          className="h-11 self-center"
          disabled={loadingOlder}
          onClick={() => void older()}
        >
          {t("older")}
        </Button>
      )}
      {!chat && !error && (
        <p role="status" className="py-6 text-center text-sm text-muted-foreground">
          {t("loading")}
        </p>
      )}
      {chat &&
        byDay(
          chat.messages.map((m) => ({ ...m, id: String(m.seq) })),
          (m) => (
            <>
              <TeamBubble
                message={m}
                mine={m.from === "WRITER"}
                who={m.from === "WRITER" ? t("you") : t("team")}
                state={m.from === "WRITER" && <Check aria-label={t("sent")} className="size-3" />}
              />
              {stop?.card && stop.at === m.seq && (
                <StopHere stop={stop.card} closed={chat.status === "CLOSED"} />
              )}
            </>
          ),
        )}
      {outgoing.map((m) => (
        <div key={m.id} className="flex flex-col gap-1">
          <TeamBubble
            message={m}
            mine
            who={t("you")}
            state={!m.failed && <Clock aria-label={t("sending")} className="size-3" />}
          />
          {m.failed && (
            <Button
              type="button"
              variant="outline"
              className="h-11 self-end"
              onClick={() => void send(m)}
            >
              <RotateCw aria-hidden />
              {t("again")}
            </Button>
          )}
        </div>
      ))}
      {sentNow && waits && (
        <p role="status" className="px-1 text-center text-sm text-muted-foreground">
          {t("received")}
        </p>
      )}
      {starting && (
        <GuestForm
          about={about}
          onRemove={() => setAbout(null)}
          onStarted={(started) => {
            localStorage.setItem(MARKER, "1");
            setAbout(null);
            setError("");
            setChat(started);
            setSentNow(true);
          }}
        />
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 px-1 text-sm">
          <p className="text-destructive">{errorText(error)}</p>
          {!chat && (
            <Button type="button" variant="outline" className="h-11" onClick={() => void open()}>
              {t("reload")}
            </Button>
          )}
        </div>
      )}
    </ChatFrame>
  );
}

/** The product the next message is about; it can be taken off. */
function About({ product, onRemove }: { product: Product | null; onRemove: () => void }) {
  const t = useTranslations("TeamChat");
  if (!product) return null;
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-background pl-3 text-sm">
      <Gem aria-hidden className="size-4 shrink-0 text-gold-text" />
      <ProductName product={product} />
      <Button
        type="button"
        variant="ghost"
        aria-label={t("removeProduct")}
        onClick={onRemove}
        className="size-11 p-0"
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}

function ProductName({ product }: { product: Product }) {
  const t = useTranslations("TeamChat");
  const locale = useLocale() as Locale;
  return (
    <span className="min-w-0 flex-1 truncate">
      {t("aboutProduct", { name: product.name[locale] })}
    </span>
  );
}

function StopHere({
  stop,
  closed,
}: {
  stop: NonNullable<ReturnType<typeof stoppedAt>>;
  closed: boolean;
}) {
  const t = useTranslations("TeamChat");
  const id = useId();
  const quote = (m: TeamMessage) => (
    <span className="line-clamp-2 break-words text-muted-foreground">{m.text}</span>
  );
  return (
    <section
      aria-labelledby={id}
      className="my-2 flex flex-col gap-2 rounded-lg border border-gold/70 bg-card px-4 py-3 text-sm"
    >
      <h2 id={id} className="font-sans text-base font-semibold">
        {t("stop.title")}
      </h2>
      {stop.mine && (
        <p>
          <span className="font-medium">{t("stop.mine")}</span> {quote(stop.mine)}
        </p>
      )}
      {stop.team && (
        <p>
          <span className="font-medium">{t("stop.team")}</span> {quote(stop.team)}
        </p>
      )}
      <p>{closed ? t("stop.closed") : stop.waits ? t("stop.waits") : t("stop.answered")}</p>
    </section>
  );
}

/** A guest gives a name and one way to be reached together with the first message. */
function GuestForm({
  about,
  onRemove,
  onStarted,
}: {
  about: Product | null;
  onRemove: () => void;
  onStarted: (chat: Chat) => void;
}) {
  const t = useTranslations("TeamChat");
  const errorText = useErrorText();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** The same message sent again goes on with the conversation it started, also when the answer was lost. */
  const messageId = useRef("");

  async function submit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const input = { name: value("name"), contact: value("contact"), text: value("text") };
    const missing = Object.entries(input).filter(([, v]) => !v);
    if (missing.length > 0)
      return setErrors(Object.fromEntries(missing.map(([k]) => [k, "required"])));
    setBusy(true);
    setErrors({});
    messageId.current ||= crypto.randomUUID();
    const result = await sendJson<Chat>("POST", `${API}/guest`, {
      name: input.name,
      contact: input.contact,
      message: { id: messageId.current, text: input.text, product: about?.slug ?? null },
    });
    setBusy(false);
    if (result.ok) return onStarted(result.data);
    const { form: whole, ...fields } = result.errors;
    setErrors(Object.keys(fields).length > 0 ? fields : { form: whole ?? "server" });
  }

  const says = (key: string) =>
    errors[key] === "required" ? t("guest.required") : errors[key] && errorText(errors[key]);
  const field = (key: string) => ({
    id: `${id}-${key}`,
    name: key,
    "aria-invalid": errors[key] ? (true as const) : undefined,
    "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined,
  });
  const problem = (key: string) =>
    errors[key] && (
      <p id={`${id}-${key}-error`} role="alert" className="text-sm text-destructive">
        {says(key)}
      </p>
    );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit(new FormData(e.currentTarget));
      }}
      className="flex flex-col gap-4 rounded-lg border bg-card p-4"
    >
      <p className="text-sm">{t("guest.text")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{t("guest.name")}</Label>
          <Input {...field("name")} maxLength={80} autoComplete="name" className="h-11" />
          {problem("name")}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-contact`}>{t("guest.contact")}</Label>
          <Input {...field("contact")} maxLength={254} autoComplete="tel" className="h-11" />
          {problem("contact")}
        </div>
      </div>
      <About product={about} onRemove={onRemove} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-text`}>{t("guest.message")}</Label>
        <textarea
          {...field("text")}
          rows={4}
          maxLength={TEXT_MAX}
          className="rounded-lg border border-input bg-background p-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
        />
        {problem("text")}
      </div>
      {problem("form")}
      <Button
        type="submit"
        size="lg"
        disabled={busy}
        aria-busy={busy || undefined}
        className="h-11"
      >
        {t("guest.send")}
      </Button>
    </form>
  );
}
