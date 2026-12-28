const fs=require("fs");
const w=(f,s)=>{fs.mkdirSync(f.replace(/\/[^/]+$/,""),{recursive:true});fs.writeFileSync(f,s)};
const ed=(f,...rs)=>{let s=fs.readFileSync(f,"utf8");for(const [a,b] of rs){if(!s.includes(a))throw new Error(f+" :: "+a.slice(0,90));s=s.replace(a,()=>b)}fs.writeFileSync(f,s)};
w("src/types/team-chat.ts",`import type { LocalizedText, Page } from "./api";

/** The chat with the Jeparla team (#641, backend az.jeparla.teamchat). */
export type TeamMessage = {
  /** Place in the conversation. */
  seq: number;
  id: string;
  at: string;
  from: "WRITER" | "TEAM";
  /** Plain text. */
  text: string;
  product: { slug: string; name: LocalizedText } | null;
};

export type TeamChatWriter = "STORE" | "CUSTOMER" | "GUEST";

/** The own conversation; a guest without a name has not started one. */
export type TeamChat = {
  writer: TeamChatWriter;
  name: string | null;
  status: "OPEN" | "CLOSED" | null;
  messages: TeamMessage[];
  hasOlder: boolean;
  unread: number;
};

export type AdminTeamChat = {
  id: number;
  writer: TeamChatWriter;
  name: string;
  /** Of a guest: as typed, not confirmed. */
  contact: string | null;
  storeId: number | null;
  status: "OPEN" | "CLOSED";
  waiting: boolean;
  lastAt: string;
  lastText: string;
  lastFrom: TeamMessage["from"];
  messages: number;
};

export type AdminTeamChatList = { waiting: number; chats: Page<AdminTeamChat> };
export type AdminTeamChatDetail = { chat: AdminTeamChat; messages: Page<TeamMessage> };
`);
w("src/lib/team-chat/messages.ts",`import type { TeamMessage } from "@/types/team-chat";

/** Both lists as one, in order; a message that came twice is there once. */
export function merge(known: TeamMessage[], more: TeamMessage[]): TeamMessage[] {
  const bySeq = new Map([...known, ...more].map((m) => [m.seq, m]));
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

const last = <T>(list: T[], is: (m: T) => boolean) => list.filter(is).at(-1) ?? null;

/** Where the conversation stopped: the last words of both sides, and whether an answer is still to come. */
export function stoppedAt(messages: TeamMessage[]) {
  if (messages.length === 0) return null;
  return {
    mine: last(messages, (m) => m.from === "WRITER"),
    team: last(messages, (m) => m.from === "TEAM"),
    waits: messages.at(-1)!.from === "WRITER",
  };
}

/** Set once somebody wrote from this browser: only then do pages ask for unread answers. */
export const MARKER = "jeparla-team-chat";
export const TEXT_MAX = 2000;
`);
w("src/lib/team-chat/messages.test.ts",`import { describe, expect, it } from "vitest";
import type { TeamMessage } from "@/types/team-chat";
import { merge, stoppedAt } from "./messages";

const m = (seq: number, from: TeamMessage["from"], text = \`\${seq}\`): TeamMessage => ({
  seq,
  id: \`id-\${seq}\`,
  at: "2026-12-28T08:00:00Z",
  from,
  text,
  product: null,
});

describe("team chat messages", () => {
  it("joins pages in order and keeps a message that came twice once", () => {
    const all = merge([m(3, "TEAM"), m(5, "WRITER")], [m(1, "WRITER"), m(5, "WRITER"), m(9, "TEAM")]);
    expect(all.map((x) => x.seq)).toEqual([1, 3, 5, 9]);
  });

  it("says where it stopped", () => {
    expect(stoppedAt([])).toBeNull();
    expect(stoppedAt([m(1, "WRITER"), m(2, "TEAM")])).toMatchObject({
      mine: { seq: 1 },
      team: { seq: 2 },
      waits: false,
    });
    expect(stoppedAt([m(2, "TEAM"), m(3, "WRITER")])).toMatchObject({ waits: true });
    expect(stoppedAt([m(3, "WRITER")])).toMatchObject({ team: null, waits: true });
  });
});
`);
w("src/lib/team-chat/server.ts",`import { cookies } from "next/headers";
import { apiFetch, ApiError, type RequestOptions } from "@/lib/api/http";
import { visitorHeaders } from "@/lib/api/live";
import { USING_MOCK } from "@/lib/api/mode";
import { problemResponse } from "@/lib/api/problem";
import { ACCESS_COOKIE, REFRESH_COOKIE, userFetch } from "@/lib/auth/backend";
import { requestLocale } from "@/lib/auth/server";
import type { TeamChat } from "@/types/team-chat";

/** A guest's key to the own conversation. JavaScript never sees it; sent only to these routes. */
const GUEST_COOKIE = "jeparla_team_chat";
const YEAR = 365 * 86_400;

/** The sample data keeps nothing: every visit is a guest's first one. */
export const EMPTY_CHAT: TeamChat = {
  writer: "GUEST",
  name: null,
  status: null,
  messages: [],
  hasOlder: false,
  unread: 0,
};

/**
 * A call about the own conversation: as the signed-in user, or as the guest whose key is in the cookie.
 * Which conversation it is, the backend decides from these alone.
 */
export async function teamCall<T>(
  request: Request,
  path: string,
  options: Pick<RequestOptions, "method" | "body" | "query"> = {},
): Promise<T> {
  const jar = await cookies();
  const locale = requestLocale(request);
  const relay = await visitorHeaders();
  if (jar.has(ACCESS_COOKIE) || jar.has(REFRESH_COOKIE)) {
    try {
      return await userFetch<T>(\`/team-chat\${path}\`, {
        ...options,
        locale,
        headers: relay,
        canRefresh: true,
      });
    } catch (e) {
      // A session that ended is a guest again.
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    }
  }
  const key = jar.get(GUEST_COOKIE)?.value;
  return apiFetch<T>(\`/team-chat\${path}\`, {
    ...options,
    locale,
    headers: { ...relay, ...(key && { "X-Team-Chat-Key": key }) },
  });
}

export async function keepGuestKey(key: string) {
  (await cookies()).set(GUEST_COOKIE, key, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/team-chat",
    maxAge: YEAR,
  });
}

/** The answer of {@link teamCall} as a response of this site; \`mock\` stands in for it on the sample data. */
export async function answer<T>(call: () => Promise<T>, mock: T | null): Promise<Response> {
  if (USING_MOCK)
    return mock === null
      ? Response.json({ errors: { form: "unavailable" } }, { status: 503 })
      : Response.json(mock);
  try {
    const data = await call();
    return data === null
      ? new Response(null, { status: 204 })
      : Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return problemResponse(e);
  }
}

/** A message number from the query, or null. */
export function seqParam(request: Request, name: string): number | null {
  const n = Number(new URL(request.url).searchParams.get(name));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export const badRequest = () =>
  Response.json({ errors: { form: "invalid" } }, { status: 400 });
`);
w("src/app/api/team-chat/route.ts",`import { answer, EMPTY_CHAT, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** The last day of the own conversation with the Jeparla team (#641). */
export const GET = (request: Request) =>
  answer(() => teamCall<TeamChat>(request, ""), EMPTY_CHAT);
`);
for(const [p,q,c] of [["older","before","Up to 50 messages before the message `before`."],["new","after","What came after the message `after`."]])
w(`src/app/api/team-chat/${p}/route.ts`,`import { answer, badRequest, EMPTY_CHAT, seqParam, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** ${c} */
export function GET(request: Request) {
  const ${q} = seqParam(request, "${q}");
  if (${q} === null) return badRequest();
  return answer(() => teamCall<TeamChat>(request, "/${p}", { query: { ${q} } }), EMPTY_CHAT);
}
`);
w("src/app/api/team-chat/unread-count/route.ts",`import { answer, teamCall } from "@/lib/team-chat/server";

/** Answers of the team not seen yet. */
export const GET = (request: Request) =>
  answer(() => teamCall<{ unread: number }>(request, "/unread-count"), { unread: 0 });
`);
w("src/app/api/team-chat/read/route.ts",`import { readJson } from "@/lib/auth/server";
import { answer, teamCall } from "@/lib/team-chat/server";

/** Everything up to \`seq\` was seen. */
export async function POST(request: Request) {
  const body = (await readJson(request)) ?? {};
  return answer(() => teamCall<object | null>(request, "/read", { method: "POST", body }), {});
}
`);
w("src/app/api/team-chat/messages/route.ts",`import { readJson } from "@/lib/auth/server";
import { answer, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** Writes to the team; the backend checks the text and the limits. Nothing is pretended sent on the sample data. */
export async function POST(request: Request) {
  const body = (await readJson(request)) ?? {};
  return answer(() => teamCall<TeamChat>(request, "/messages", { method: "POST", body }), null);
}
`);
w("src/app/api/team-chat/guest/route.ts",`import { readJson } from "@/lib/auth/server";
import { answer, keepGuestKey, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** A guest's first message. The key of the conversation goes into an HttpOnly cookie and not to the page. */
export async function POST(request: Request) {
  const body = (await readJson(request)) ?? {};
  return answer(async () => {
    const started = await teamCall<{ key: string; chat: TeamChat }>(request, "/guest", {
      method: "POST",
      body,
    });
    await keepGuestKey(started.key);
    return started.chat;
  }, null);
}
`);
w("src/components/team-chat/messages.ts",`import type { Messages } from "next-intl";

/** The texts the team chat reads in the browser. */
export const teamChatMessages = (m: Messages) => ({
  Common: m.Common,
  TeamChat: m.TeamChat,
  Chat: { input: m.Chat.input },
  Merchant: { errors: m.Merchant.errors },
  Sell: { errors: m.Sell.errors },
  Auth: { errors: m.Auth.errors },
});
`);
w("src/components/team-chat/team-bubble.tsx",`"use client";

import { Gem } from "lucide-react";
import { useLocale } from "next-intl";
import type { ReactNode } from "react";
import { Bubble } from "@/components/chat/frame";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { TeamMessage } from "@/types/team-chat";

/** One message as plain text: React escapes it, nothing somebody wrote becomes markup or a link. */
export function TeamBubble({
  message: m,
  mine,
  who,
  state,
}: {
  message: Pick<TeamMessage, "text" | "at" | "product">;
  mine: boolean;
  who: string;
  state?: ReactNode;
}) {
  const locale = useLocale() as Locale;
  return (
    <Bubble mine={mine} who={who} at={m.at} state={state}>
      {m.product && (
        <Link
          href={\`/products/\${m.product.slug}\`}
          prefetch={false}
          className="flex min-h-11 items-center gap-2 text-sm font-medium underline underline-offset-4"
        >
          <Gem aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 break-words">{m.product.name[locale]}</span>
        </Link>
      )}
      <p className="break-words whitespace-pre-wrap">{m.text}</p>
    </Bubble>
  );
}
`);
w("src/components/team-chat/team-chat.tsx",`"use client";

import { Check, Clock, Gem, RotateCw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Composer } from "@/components/chat/composer";
import { ChatFrame } from "@/components/chat/frame";
import { byDay } from "@/components/chat/history";
import { useErrorText } from "@/components/chat/use-error-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendJson } from "@/lib/merchant/client";
import { MARKER, merge, stoppedAt, TEXT_MAX } from "@/lib/team-chat/messages";
import type { TeamChat as Chat, TeamMessage } from "@/types/team-chat";
import { TeamBubble } from "./team-bubble";

const API = "/api/team-chat";
/** An open chat asks this often; one in a hidden tab does not. */
const EVERY = 15_000;

type Product = NonNullable<TeamMessage["product"]>;
type Outgoing = { id: string; at: string; text: string; product: Product | null; failed?: boolean };

async function read(path: string): Promise<{ chat: Chat } | { error: string }> {
  try {
    const res = await fetch(\`\${API}\${path}\`, { cache: "no-store" });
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
      const result = await read(\`/new?after=\${last}\`);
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
  const unread = chat?.unread ?? 0;
  useEffect(() => {
    if (unread === 0 || last <= seen.current) return;
    const tell = () => {
      if (document.visibilityState !== "visible" || last <= seen.current) return;
      seen.current = last;
      void sendJson("POST", \`\${API}/read\`, { seq: last });
    };
    tell();
    document.addEventListener("visibilitychange", tell);
    return () => document.removeEventListener("visibilitychange", tell);
  }, [unread, last]);

  async function send(message: Outgoing) {
    setOutgoing((all) => [
      ...all.filter((m) => m.id !== message.id),
      { ...message, failed: false },
    ]);
    const result = await sendJson<Chat>("POST", \`\${API}/messages\`, {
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
    const result = await read(\`/older?before=\${first}\`);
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
      scrollKey={\`\${last}-\${outgoing.length}-\${error}-\${sentNow}\`}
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
  return (
    <span className="min-w-0 flex-1 truncate">
      {t("aboutProduct", { name: product.name[t("lang") as "az" | "en" | "ru"] })}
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
  /** The same message sent twice is written once. */
  const messageId = useRef("");

  async function submit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const input = { name: value("name"), contact: value("contact"), text: value("text") };
    const missing = Object.entries(input).filter(([, v]) => !v);
    if (missing.length > 0) return setErrors(Object.fromEntries(missing.map(([k]) => [k, "required"])));
    setBusy(true);
    setErrors({});
    messageId.current ||= crypto.randomUUID();
    const result = await sendJson<Chat>("POST", \`\${API}/guest\`, {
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
    id: \`\${id}-\${key}\`,
    name: key,
    "aria-invalid": errors[key] ? (true as const) : undefined,
    "aria-describedby": errors[key] ? \`\${id}-\${key}-error\` : undefined,
  });
  const problem = (key: string) =>
    errors[key] && (
      <p id={\`\${id}-\${key}-error\`} role="alert" className="text-sm text-destructive">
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
          <Label htmlFor={\`\${id}-name\`}>{t("guest.name")}</Label>
          <Input {...field("name")} maxLength={80} autoComplete="name" className="h-11" />
          {problem("name")}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={\`\${id}-contact\`}>{t("guest.contact")}</Label>
          <Input {...field("contact")} maxLength={254} autoComplete="tel" className="h-11" />
          {problem("contact")}
        </div>
      </div>
      <About product={about} onRemove={onRemove} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={\`\${id}-text\`}>{t("guest.message")}</Label>
        <textarea
          {...field("text")}
          rows={4}
          maxLength={TEXT_MAX}
          className="rounded-lg border border-input bg-background p-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
        />
        {problem("text")}
      </div>
      {problem("form")}
      <Button type="submit" size="lg" disabled={busy} aria-busy={busy || undefined} className="h-11">
        {t("guest.send")}
      </Button>
    </form>
  );
}
`);
w("src/components/team-chat/chat-skeleton.tsx",`import { Skeleton } from "@/components/ui/skeleton";

export function TeamChatSkeleton() {
  return (
    <div
      data-chat-page=""
      aria-busy="true"
      className="fixed inset-0 z-50 flex flex-col bg-background"
    >
      <div className="h-14 border-b bg-card" />
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-end gap-3 px-3 py-4">
        <Skeleton className="h-20 w-3/4 rounded-2xl" />
      </div>
      <div className="h-15 border-t bg-card" />
    </div>
  );
}
`);
w("src/components/team-chat/team-chat-count.tsx",`"use client";

import { useEffect, useState } from "react";
import { MARKER } from "@/lib/team-chat/messages";

/** Unread answers of the team, asked for only in a browser that has written to it. */
export function TeamChatCount({ label }: { label: string }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!localStorage.getItem(MARKER)) return;
    const stop = new AbortController();
    fetch("/api/team-chat/unread-count", { cache: "no-store", signal: stop.signal })
      .then((res) => (res.ok ? res.json() : { unread: 0 }))
      .then((body: { unread: number }) => setUnread(body.unread))
      .catch(() => {});
    return () => stop.abort();
  }, []);
  if (unread === 0) return null;
  return (
    <span className="ml-1.5 inline-block rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
      <span aria-hidden>{unread > 99 ? "99+" : unread}</span>
      <span className="sr-only">
        {label}: {unread}
      </span>
    </span>
  );
}
`);
w("src/app/[locale]/contact/chat/page.tsx",`import type { Metadata } from "next";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { TeamChatSkeleton } from "@/components/team-chat/chat-skeleton";
import { teamChatMessages } from "@/components/team-chat/messages";
import { TeamChat } from "@/components/team-chat/team-chat";
import { routing } from "@/i18n/routing";
import { api } from "@/lib/api";

export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "TeamChat" });
  return {
    title: t("title"),
    description: t("description"),
    robots: { index: false, follow: true },
  };
}

type Props = PageProps<"/[locale]/contact/chat">;

async function Chat({ searchParams }: Pick<Props, "searchParams">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const { product: slug } = await searchParams;
  const product =
    typeof slug === "string" && slug.length <= 200
      ? await api.getProduct(slug).catch(() => null)
      : null;
  return (
    <IntlProvider locale={locale} messages={teamChatMessages(await getMessages({ locale }))}>
      <TeamChat
        backHref={product ? \`/products/\${product.slug}\` : "/contact"}
        product={product && { slug: product.slug, name: product.name }}
      />
    </IntlProvider>
  );
}

/** Customers and guests write to the Jeparla team (#641). Its code loads only here. */
export default function TeamChatPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<TeamChatSkeleton />}>
      <Chat searchParams={searchParams} />
    </Suspense>
  );
}
`);
w("src/app/[locale]/merchant/jeparla/page.tsx",`import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages } from "next-intl/server";
import { Suspense } from "react";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { merchantMetadata } from "@/components/merchant/merchant-shell";
import { TeamChatSkeleton } from "@/components/team-chat/chat-skeleton";
import { teamChatMessages } from "@/components/team-chat/messages";
import { TeamChat } from "@/components/team-chat/team-chat";
import { routing } from "@/i18n/routing";
import { merchantContext } from "@/lib/merchant/server";

export const generateMetadata = () => merchantMetadata("jeparla");

async function Chat() {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  await merchantContext({ storeRequired: false });
  return (
    <IntlProvider locale={locale} messages={teamChatMessages(await getMessages({ locale }))}>
      <TeamChat backHref="/merchant" />
    </IntlProvider>
  );
}

/** The store writes to the Jeparla team (#641), apart from the product chat. */
export default function MerchantTeamChatPage() {
  return (
    <Suspense fallback={<TeamChatSkeleton />}>
      <Chat />
    </Suspense>
  );
}
`);
w("src/components/team-chat/unread-answers.tsx",`import { getTranslations } from "next-intl/server";
import { USING_MOCK } from "@/lib/api";
import { userFetch } from "@/lib/auth/backend";

/** Unread answers of the team next to the cabinet's tab; nothing when there are none or the API is down. */
export async function UnreadAnswers() {
  if (USING_MOCK) return null;
  const [count, t] = await Promise.all([
    userFetch<{ unread: number }>("/team-chat/unread-count").then(
      (r) => r.unread,
      () => 0,
    ),
    getTranslations("Merchant.nav"),
  ]);
  if (count === 0) return null;
  return (
    <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{t("unread", { count })}</span>
    </span>
  );
}
`);
// --- admin
const R="src/app/api/admin/team-chats/[id]/";
w(R+"new/route.ts",`import { USING_MOCK } from "@/lib/api/mode";
import { adminCall } from "@/lib/admin/live";
import { notFound, readId } from "@/lib/admin/server";
import { badRequest } from "@/lib/team-chat/server";

/** What the writer added after the message \`after\` (0: everything). The backend checks the role and audits it. */
export async function GET(request: Request, ctx: RouteContext<"/api/admin/team-chats/[id]/new">) {
  const id = readId((await ctx.params).id);
  if (id === null) return notFound();
  const after = Number(new URL(request.url).searchParams.get("after"));
  if (!Number.isSafeInteger(after) || after < 0) return badRequest();
  if (USING_MOCK) return Response.json([]);
  return adminCall(request, \`/admin/team-chats/\${id}/new?after=\${after}\`, { method: "GET" });
}
`);
w(R+"messages/route.ts",`import { z } from "zod";
import { USING_MOCK } from "@/lib/api/mode";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";
import { TEXT_MAX } from "@/lib/team-chat/messages";

const message = z.object({ id: z.uuid(), text: z.string().trim().min(1).max(TEXT_MAX) });

/** The team's answer. No sample-data version: nothing is pretended sent. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/admin/team-chats/[id]/messages">,
) {
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  const id = readId((await ctx.params).id);
  const read = await readAdmin(request, message, { live: true });
  if (read instanceof Response) return read;
  if (id === null) return notFound();
  return adminCall(request, \`/admin/team-chats/\${id}/messages\`, { body: read.data });
}
`);
w(R+"status/route.ts",`import { z } from "zod";
import { USING_MOCK } from "@/lib/api/mode";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";

/** Closes a conversation or opens it again. */
export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/admin/team-chats/[id]/status">,
) {
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  const id = readId((await ctx.params).id);
  const read = await readAdmin(request, z.object({ open: z.boolean() }), { live: true });
  if (read instanceof Response) return read;
  if (id === null) return notFound();
  return adminCall(request, \`/admin/team-chats/\${id}/status\`, { method: "PUT", body: read.data });
}
`);
w(R+"route.ts",`import { z } from "zod";
import { USING_MOCK } from "@/lib/api/mode";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";

/** Deletes a conversation for good, when its writer asks for it. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/team-chats/[id]">) {
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  const id = readId((await ctx.params).id);
  const read = await readAdmin(request, z.object({}), { live: true });
  if (read instanceof Response) return read;
  if (id === null) return notFound();
  return adminCall(request, \`/admin/team-chats/\${id}\`, { method: "DELETE" });
}
`);
w("src/lib/api/mock/team-chat-demo.ts",`import type { AdminTeamChat, AdminTeamChatDetail, TeamMessage } from "@/types/team-chat";
import { DEMO_STORE } from "./merchant-demo";

const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

type Said = [hours: number, from: TeamMessage["from"], text: string];

const CHATS: [Pick<AdminTeamChat, "id" | "writer" | "name" | "contact" | "storeId">, Said[]][] = [
  [
    { id: 1, writer: "STORE", name: DEMO_STORE.name, contact: "+994 00 000 00 01", storeId: DEMO_STORE.id },
    [
      [50, "WRITER", "Salam. Mağazanın loqosunu haradan dəyişmək olar?"],
      [47, "TEAM", "Salam. Kabinetdə «Mağaza profili» bölməsində, ən yuxarıda."],
      [2, "WRITER", "Tapdım, sağ olun. Bir də filial əlavə etmək istəyirəm."],
    ],
  ],
  [
    { id: 2, writer: "GUEST", name: "Leyla (nümunə)", contact: "leyla@example.com", storeId: null },
    [
      [30, "WRITER", "Üzük ölçümü bilmirəm, necə seçim?"],
      [28, "TEAM", "Ölçü bələdçisi səhifəsində evdə ölçmə qaydası var. Mağaza da ölçünü dəqiqləşdirəcək."],
    ],
  ],
];

/** Invented conversations with the team for the admin pages of the sample data. */
export function demoTeamChats(): AdminTeamChatDetail[] {
  return CHATS.map(([who, said]) => {
    const content = said.map(([hours, from, text], i): TeamMessage => ({
      seq: who.id * 100 + i,
      id: \`demo-\${who.id}-\${i}\`,
      at: at(hours),
      from,
      text,
      product: null,
    }));
    const last = content.at(-1)!;
    return {
      chat: {
        ...who,
        status: "OPEN",
        waiting: last.from === "WRITER",
        lastAt: last.at,
        lastText: last.text,
        lastFrom: last.from,
        messages: content.length,
      },
      messages: { content, page: 0, size: 200, totalElements: content.length, totalPages: 1 },
    };
  });
}
`);
ed("src/lib/api/admin.ts",[`import { demoChat, demoWithoutStore } from "./mock/chat-demo";`,`import type { AdminTeamChatDetail, AdminTeamChatList } from "@/types/team-chat";
import { demoChat, demoWithoutStore } from "./mock/chat-demo";
import { demoTeamChats } from "./mock/team-chat-demo";`],[`  /** GET /admin/intake (V79)`,`  /** GET /admin/team-chats (#641): who wrote to the team, unanswered ones first; \`stores\` narrows to one side. */
  teamChats(query: ListQuery & { stores?: boolean }): Promise<AdminTeamChatList>;
  /** GET /admin/team-chats/{id}?page=: 200 messages a page from the first one. Audited. */
  teamChat(id: number, page: number): Promise<AdminTeamChatDetail | null>;
  /** GET /admin/intake (V79)`],[`  async intake({ page, size }) {`,`  async teamChats({ stores, ...query }) {
    const all = demoTeamChats().map((d) => d.chat);
    const side = all.filter((c) => stores === undefined || (c.writer === "STORE") === stores);
    return {
      waiting: all.filter((c) => c.waiting).length,
      chats: samplePage(side, query, (c) => \`\${c.name} \${c.lastText}\`),
    };
  },
  async teamChat(id) {
    return demoTeamChats().find((d) => d.chat.id === id) ?? null;
  },
  async intake({ page, size }) {`]);
ed("src/lib/api/admin-http.ts",[`import type { PlanPeriod } from`,`import type { AdminTeamChatDetail, AdminTeamChatList } from "@/types/team-chat";
import type { PlanPeriod } from`],[`  intake: ({ page, size }) =>`,`  teamChats: ({ q, page = 0, stores }) =>
    userFetch<AdminTeamChatList>("/admin/team-chats", {
      query: { page, size: ADMIN_PAGE_SIZE, ...(q ? { q } : {}), stores },
    }),
  teamChat: (id, page) =>
    orNull(userFetch<AdminTeamChatDetail>(\`/admin/team-chats/\${id}\`, { query: { page } })),
  intake: ({ page, size }) =>`]);
ed("src/types/admin.ts",[`  | "SAMPLE_STORE";`,`  | "SAMPLE_STORE"
  | "TEAM_CHAT";`]);
ed("src/lib/admin/filter.ts",[`  "SAMPLE_STORE",
`,`  "SAMPLE_STORE",
  "TEAM_CHAT",
`]);
ed("src/components/notifications/notification-items.tsx",[`  ADMIN_CHAT_WRITTEN: MessagesSquare,`,`  ADMIN_CHAT_WRITTEN: MessagesSquare,
  ADMIN_TEAM_CHAT: MessageCircle,
  TEAM_CHAT_ANSWERED: MessageCircle,`],[`  MessagesSquare,`,`  MessageCircle,
  MessagesSquare,`]);
ed("src/lib/api/mock/notices-demo.ts",[`  store: ["Yeni`,`  team: ["Bizə yazıb", "Mağaza Jeparla komandasına yazıb və cavab gözləyir."],
  store: ["Yeni`],[`    row(5, "ADMIN_P`,`    row(6, "ADMIN_TEAM_CHAT", texts.team, "/admin/chats/team/1", 0.5, { count: 2 }),
    row(5, "ADMIN_P`]);
// admin pages: split
let page=fs.readFileSync("src/app/[locale]/admin/chats/page.tsx","utf8");
let i=page.indexOf("async function Chats("), j=page.indexOf("/** Which sellers wrote");
let body=page.slice(i,j);
body=body.replace("async function Chats({ searchParams }: { searchParams: SP })","/** Which sellers wrote in the product chat, the last one first (#632). */\nexport async function ProductChats({ searchParams }: { searchParams: Promise<SearchParams> })")
 .replace(`className="flex max-w-xl items-end gap-2">`,`className="flex max-w-xl items-end gap-2">\n            <input type="hidden" name="tab" value="products" />`)
 .replaceAll(`listHref("/admin/chats", { q,`,`listHref("/admin/chats", { tab: "products", q,`);
w("src/components/admin/product-chats.tsx",page.slice(0,i).replace(/export const generateMetadata[\s\S]*$/,"").replace(`import { AdminPage, first } from "@/components/admin/admin-page";`,`import { first } from "@/components/admin/admin-page";`).replace(`import { adminMetadata } from "@/components/admin/admin-shell";\n`,"").trimEnd()+"\n\ntype SearchParams = Record<string, string | string[] | undefined>;\n\n"+body.trimEnd()+"\n");
w("src/app/[locale]/admin/chats/page.tsx",`import { getTranslations } from "next-intl/server";
import { AdminPage, first } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { ProductChats } from "@/components/admin/product-chats";
import { TeamChats } from "@/components/admin/team-chats";
import { Link } from "@/i18n/navigation";
import { cn } from "cn";

export const generateMetadata = () => adminMetadata("chats");

type SP = PageProps<"/[locale]/admin/chats">["searchParams"];

async function Tabs({ searchParams }: { searchParams: SP }) {
  const [sp, t] = await Promise.all([searchParams, getTranslations("Admin.chats")]);
  const products = first(sp.tab) === "products";
  const tab = (href: string, label: string, current: boolean) => (
    <Link
      href={href}
      prefetch={false}
      aria-current={current ? "page" : undefined}
      className={cn(
        "-mb-px flex h-11 items-center border-b-2 px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        current
          ? "border-primary font-semibold"
          : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label={t("tabs")} className="flex gap-1 border-b">
        {tab("/admin/chats", t("team.tab"), !products)}
        {tab("/admin/chats?tab=products", t("productsTab"), products)}
      </nav>
      {products ? (
        <ProductChats searchParams={searchParams} />
      ) : (
        <TeamChats searchParams={searchParams} />
      )}
    </div>
  );
}

/** Who writes to the team (#641), and which sellers add products by chat (#632). */
export default function Page({ searchParams }: PageProps<"/[locale]/admin/chats">) {
  return (
    <AdminPage page="chats">
      <Tabs searchParams={searchParams} />
    </AdminPage>
  );
}
`);
ed("src/app/[locale]/admin/chats/[storeId]/page.tsx",[`          href="/admin/chats"
`,`          href="/admin/chats?tab=products"
`]);
w("src/components/admin/team-chats.tsx",`import { ArrowRight, Search } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { first } from "@/components/admin/admin-page";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listHref, Pager, pageParam } from "@/components/ui/pager";
import { Link } from "@/i18n/navigation";
import { searchParam } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";
import { bakuDateTime } from "@/lib/merchant/intake";

type SearchParams = Record<string, string | string[] | undefined>;

const SIDES = ["", "stores", "customers"] as const;

/** Conversations with the team (#641), those without an answer first. */
export async function TeamChats({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ api }, sp, t, tc] = await Promise.all([
    adminContext(),
    searchParams,
    getTranslations("Admin.chats.team"),
    getTranslations("Admin.chats"),
  ]);
  const q = searchParam(first(sp.q));
  const page = pageParam(sp.page);
  const side = SIDES.find((s) => s === first(sp.from)) ?? "";
  const { waiting, chats } = await api.teamChats({
    q,
    page,
    stores: side === "" ? undefined : side === "stores",
  });

  return (
    <section aria-labelledby="team-chats" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="team-chats" className="text-2xl">
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("waiting", { count: waiting })}</p>
      </div>
      <nav aria-label={t("filter")} className="flex flex-wrap gap-2">
        {SIDES.map((s) => (
          <Link
            key={s}
            href={listHref("/admin/chats", { from: s, q })}
            prefetch={false}
            aria-current={s === side ? "page" : undefined}
            className={buttonVariants({
              variant: s === side ? "default" : "outline",
              className: "h-11",
            })}
          >
            {t(\`from.\${s || "all"}\`)}
          </Link>
        ))}
      </nav>
      <form role="search" className="flex max-w-xl items-end gap-2">
        {side && <input type="hidden" name="from" value={side} />}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Label htmlFor="team-chat-q">{t("search")}</Label>
          <Input id="team-chat-q" name="q" type="search" defaultValue={q} className="h-11" />
        </div>
        <Button type="submit" variant="outline" className="h-11">
          <Search aria-hidden />
          {tc("find")}
        </Button>
      </form>
      {chats.content.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {q || side ? tc("notFound") : t("empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {chats.content.map((c) => (
            <li
              key={c.id}
              className="flex flex-col gap-4 rounded-lg border bg-card p-4 lg:flex-row lg:items-start lg:justify-between"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl break-words">{c.name}</h3>
                  <Badge variant="outline">{t(\`writer.\${c.writer}\`)}</Badge>
                  {c.waiting && <Badge variant="gold">{t("unanswered")}</Badge>}
                  {c.status === "CLOSED" && <Badge variant="outline">{t("closed")}</Badge>}
                </div>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {tc("last", { at: bakuDateTime(c.lastAt) })}
                </p>
                <p className="line-clamp-2 break-words">
                  {c.lastFrom === "TEAM" && (
                    <span className="text-muted-foreground">{t("we")} </span>
                  )}
                  {c.lastText}
                </p>
              </div>
              {/* Not prefetched: every opened conversation is written to the audit log. */}
              <Link
                href={\`/admin/chats/team/\${c.id}\`}
                prefetch={false}
                aria-label={t("openNamed", { name: c.name })}
                className={buttonVariants({ size: "lg", className: "shrink-0 self-start" })}
              >
                {t("open")}
                <ArrowRight aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager
        page={page}
        totalPages={chats.totalPages}
        href={(p) => listHref("/admin/chats", { from: side, q, page: p })}
        labels={{
          pagination: tc("pagination"),
          prev: tc("prev"),
          next: tc("next"),
          page: tc("page", { page: page + 1, total: chats.totalPages }),
        }}
      />
    </section>
  );
}
`);
w("src/app/[locale]/admin/chats/team/[id]/page.tsx",`import { ArrowLeft } from "lucide-react";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { AdminTeamChat } from "@/components/admin/admin-team-chat";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { teamChatMessages } from "@/components/team-chat/messages";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { listHref, Pager, pageParam } from "@/components/ui/pager";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { adminContext } from "@/lib/admin/server";

// Private: one sample id prerenders the static shell, as on the product chat page.
export function generateStaticParams() {
  return [{ id: "0" }];
}

export const generateMetadata = () => adminMetadata("chats");

type Props = PageProps<"/[locale]/admin/chats/team/[id]">;

async function Chat({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const [{ api }, { id: raw }, sp] = await Promise.all([adminContext(), params, searchParams]);
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const page = pageParam(sp.page);
  const [detail, t, tc, m] = await Promise.all([
    api.teamChat(id, page),
    getTranslations("Admin.chats.team"),
    getTranslations("Admin.chats"),
    getMessages({ locale }),
  ]);
  if (!detail) notFound();
  const { chat, messages } = detail;

  return (
    <IntlProvider locale={locale} messages={{ ...teamChatMessages(m), Admin: m.Admin }}>
      <div className="flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 className="text-2xl break-words">{chat.name}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="outline">{t(\`writer.\${chat.writer}\`)}</Badge>
            {chat.status === "CLOSED" && <Badge variant="outline">{t("closed")}</Badge>}
            {chat.contact && <span className="break-all tabular-nums">{chat.contact}</span>}
            {chat.contact && chat.writer === "GUEST" && <span>{t("unconfirmed")}</span>}
          </div>
        </div>
        <Pager
          page={page}
          totalPages={messages.totalPages}
          href={(p) => listHref(\`/admin/chats/team/\${id}\`, { page: p })}
          labels={{
            pagination: tc("pagination"),
            prev: tc("prev"),
            next: tc("next"),
            page: tc("page", { page: page + 1, total: messages.totalPages }),
          }}
        />
        <AdminTeamChat
          key={page}
          chat={chat}
          messages={messages.content}
          live={page >= messages.totalPages - 1}
        />
        <Link
          href="/admin/chats"
          className={buttonVariants({ variant: "outline", size: "lg", className: "self-start" })}
        >
          <ArrowLeft aria-hidden />
          {tc("back")}
        </Link>
      </div>
    </IntlProvider>
  );
}

/** One conversation with the team from its first message, with the answer below it (#641). */
export default function Page({ params, searchParams }: Props) {
  return (
    <AdminPage page="chats">
      <Chat params={params} searchParams={searchParams} />
    </AdminPage>
  );
}
`);
w("src/components/admin/admin-team-chat.tsx",`"use client";

import { Lock, LockOpen, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { byDay } from "@/components/chat/history";
import { useErrorText } from "@/components/chat/use-error-text";
import { TeamBubble } from "@/components/team-chat/team-bubble";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/i18n/navigation";
import { sendJson } from "@/lib/merchant/client";
import { merge, TEXT_MAX } from "@/lib/team-chat/messages";
import type { AdminTeamChat as Chat, TeamMessage } from "@/types/team-chat";
import { AdminDialog, useAdminForm } from "./admin-dialog";

const EVERY = 20_000;

/** Reads, answers and closes one conversation. \`live\`: the newest page, which also shows what comes in now. */
export function AdminTeamChat({
  chat,
  messages: first,
  live,
}: {
  chat: Chat;
  messages: TeamMessage[];
  live: boolean;
}) {
  const t = useTranslations("Admin.chats.team");
  const tt = useTranslations("TeamChat");
  const errorText = useErrorText();
  const router = useRouter();
  const [messages, setMessages] = useState(first);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const remove = useAdminForm();
  /** One answer keeps its id until it is written, so a lost reply does not write it twice. */
  const answerId = useRef("");
  const api = \`/api/admin/team-chats/\${chat.id}\`;
  const last = messages.at(-1)?.seq ?? 0;

  const refresh = useCallback(async () => {
    const res = await fetch(\`\${api}/new?after=\${last}\`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const more = (await res.json()) as TeamMessage[];
    if (more.length > 0) setMessages((all) => merge(all, more));
  }, [api, last]);

  useEffect(() => {
    if (!live) return;
    const ask = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = setInterval(ask, EVERY);
    return () => clearInterval(timer);
  }, [live, refresh]);

  async function send() {
    const answer = text.trim();
    if (!answer || busy) return;
    setBusy(true);
    setError("");
    answerId.current ||= crypto.randomUUID();
    const result = await sendJson("POST", \`\${api}/messages\`, { id: answerId.current, text: answer });
    if (result.ok) {
      answerId.current = "";
      setText("");
      if (live) await refresh();
      router.refresh();
    } else setError(result.errors.text ?? result.errors.form ?? "server");
    setBusy(false);
  }

  async function setOpen(open: boolean) {
    setBusy(true);
    setError("");
    const result = await sendJson("PUT", \`\${api}/status\`, { open });
    setBusy(false);
    if (!result.ok) return setError(result.errors.form ?? "server");
    router.refresh();
  }

  const closed = chat.status === "CLOSED";
  return (
    <div className="flex flex-col gap-4">
      <div
        role="log"
        aria-label={tt("log")}
        className="flex flex-col gap-2 rounded-lg border bg-muted/60 px-3 py-4 sm:px-4"
      >
        {byDay(
          messages.map((m) => ({ ...m, id: String(m.seq) })),
          (m) => (
            <TeamBubble
              message={m}
              mine={m.from === "TEAM"}
              who={m.from === "TEAM" ? tt("team") : chat.name}
            />
          ),
        )}
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <Label htmlFor="team-answer">{t("answer")}</Label>
        <textarea
          id="team-answer"
          rows={4}
          maxLength={TEXT_MAX}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            // Another text is another message.
            answerId.current = "";
          }}
          aria-describedby="team-answer-hint"
          className="rounded-lg border border-input bg-background p-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <p id="team-answer-hint" className="text-sm text-muted-foreground">
          {t(chat.writer === "GUEST" ? "hintGuest" : "hint")}
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(error)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="h-11" disabled={busy || !text.trim()}>
            {t("send")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={busy}
            onClick={() => void setOpen(closed)}
          >
            {closed ? <LockOpen aria-hidden /> : <Lock aria-hidden />}
            {closed ? t("reopen") : t("close")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-11 text-destructive"
            disabled={busy}
            onClick={() => setRemoving(true)}
          >
            <Trash2 aria-hidden />
            {t("delete")}
          </Button>
        </div>
      </form>
      <AdminDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("deleteTitle")}
        description={t("deleteText")}
        submitLabel={t("delete")}
        destructive
        busy={remove.busy}
        formError={remove.errors.form}
        onSubmit={async () => {
          if ((await remove.submit("DELETE", api, z.object({}), {})) === null) return;
          setRemoving(false);
          router.push("/admin/chats");
        }}
      />
    </div>
  );
}
`);
// --- links
ed("src/components/layout/site-footer.tsx",[`      { href: "/contact", label: "Footer.contact" },`,`      { href: "/contact", label: "Footer.contact" },
      { href: "/contact/chat", label: "TeamChat.write" },`],[`                    {t(l.label)}
`,`                    {t(l.label)}
                    {l.href === "/contact/chat" && <TeamChatCount label={t("TeamChat.unread")} />}
`],[`import { Link }`,`import { TeamChatCount } from "@/components/team-chat/team-chat-count";
import { Link }`]);
ed("src/components/layout/site-header.tsx",[`          items={[...items, { href: "/cart", label: t("Nav.cart") }]}`,`          items={[
            ...items,
            { href: "/cart", label: t("Nav.cart") },
            { href: "/contact/chat", label: t("TeamChat.write") },
          ]}`]);
ed("src/components/layout/mobile-nav-sheet.tsx",[`              href={item.href}
              onClick`,`              href={item.href}
              // A page few visitors open: its code is not loaded ahead (#641).
              prefetch={item.href === "/contact/chat" ? false : undefined}
              onClick`]);
ed("src/app/[locale]/contact/page.tsx",[`        {contact.email || contact.url ? (`,`        <p className="leading-relaxed text-muted-foreground">{tw("contactText")}</p>
        <Link
          href="/contact/chat"
          prefetch={false}
          className={buttonVariants({ size: "lg", className: "h-11 self-start" })}
        >
          <MessagesSquare aria-hidden />
          {tw("write")}
          <TeamChatCount label={tw("unread")} />
        </Link>
        {(contact.email || contact.url) && (`],[`        ) : (
          <p className="leading-relaxed text-muted-foreground">{th("support.none")}</p>
        )}`,`        )}`],[`  const contact = supportContact();`,`  const tw = await getTranslations({ locale, namespace: "TeamChat" });
  const contact = supportContact();`],[`  MessageCircle,`,`  MessageCircle,
  MessagesSquare,`],[`import { buttonVariants }`,`import { TeamChatCount } from "@/components/team-chat/team-chat-count";
import { buttonVariants }`]);
let pd=fs.readFileSync("src/components/pdp/product-details.tsx","utf8");
pd=pd.replace(/          <ReportButton\n[\s\S]*?\n          \/>\n/,m=>`          <div className="flex flex-wrap items-center gap-x-2">\n${m.replace(/^/gm,"  ").trimEnd()}
            {/* About the site or this listing: the store itself is reached by WhatsApp above (#641). */}
            <Link
              href={\`/contact/chat?product=\${encodeURIComponent(p.slug)}\`}
              prefetch={false}
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                className: "text-muted-foreground pointer-coarse:h-11",
              })}
            >
              <MessagesSquare aria-hidden />
              {t("teamChat")}
            </Link>
          </div>
`);fs.writeFileSync("src/components/pdp/product-details.tsx",pd);
ed("src/components/merchant/merchant-nav.tsx",[`  Bell,
`,`  Bell,
  MessagesSquare,
`],[`  { href: "/merchant/notifications"`,`  { href: "/merchant/jeparla", key: "jeparla", icon: MessagesSquare },
  { href: "/merchant/notifications"`]);
ed("src/app/[locale]/merchant/layout.tsx",[`            notifications: t("nav.notifications"),`,`            jeparla: t("nav.jeparla"),
            notifications: t("nav.notifications"),`],[`          badges={{`,`          badges={{
            jeparla: (
              <Suspense fallback={null}>
                <UnreadAnswers />
              </Suspense>
            ),`],[`import { Suspense }`,`import { UnreadAnswers } from "@/components/team-chat/unread-answers";
import { Suspense }`]);
ed("src/components/merchant/merchant-shell.tsx",[`  | "chat"
`,`  | "chat"
  | "jeparla"
`],[`      : page === "aiStudio"`,`      : page === "jeparla"
        ? t("nav.jeparla")
        : page === "aiStudio"`]);
// ------- texts
const T={
az:{nav:"Jeparla-ya yaz",pdp:"Jeparla-ya yazın",TeamChat:{lang:"az",title:"Jeparla komandası",description:"Jeparla komandasına yazın: sayt, hesab və mağaza ilə bağlı suallar.",write:"Bizə yazın",unread:"Oxunmamış cavab",contactText:"Sayt, hesab və ya mağazanızla bağlı sualı buradan yazın. Cavab həmin söhbətdə görünəcək.",back:"Geri",log:"Jeparla komandası ilə yazışma",you:"Siz",team:"Jeparla komandası",intro:"Burada Jeparla komandasına yazırsınız, cavabı komandanın üzvü verir. Məhsulun qiyməti, ölçüsü və çatdırılması barədə mağazaya məhsul səhifəsindəki WhatsApp düyməsi ilə yazın. Kart nömrəsi və şifrə göndərməyin.",older:"Əvvəlki yazışmalar",loading:"Yazışma açılır",reload:"Yenidən yoxla",sent:"Göndərildi",sending:"Göndərilir",again:"Yenidən göndər",received:"Avtomatik bildiriş: mesajınız komandaya çatdı. Cavab bu səhifədə görünəcək.",aboutProduct:"Məhsul: {name}",removeProduct:"Məhsulu çıxar",stop:{title:"Sonuncu burada qalmışdıq",mine:"Son mesajınız:",team:"Komandanın son cavabı:",waits:"Cavab hələ yazılmayıb.",answered:"Əlavə sualınız varsa, aşağıda yazın.",closed:"Komanda bu söhbəti bağlayıb. Yazsanız, yenidən açılacaq."},guest:{text:"Adınızı və sizə çatmaq üçün bir əlaqə yazın. Cavabı bu brauzerdə görəcəksiniz.",name:"Adınız",contact:"Telefon və ya e-poçt",message:"Mesajınız",send:"Göndər",required:"Bu sahəni doldurun."}},
chats:{tabs:"Söhbət növləri",productsTab:"Məhsul söhbətləri",intro:"Bizə yazanlar və məhsulları yazışaraq əlavə edən satıcılar. Açdığınız hər yazışma audit jurnalına yazılır.",team:{tab:"Bizə yazanlar",title:"Bizə yazanlar",waiting:"{count, plural, =0 {Cavab gözləyən yoxdur.} other {# söhbət cavab gözləyir.}}",filter:"Kim yazıb",from:{all:"Hamısı",stores:"Mağazalar",customers:"Müştərilər"},writer:{STORE:"Mağaza",CUSTOMER:"Müştəri",GUEST:"Qonaq"},search:"Ad və ya yazılan söz",empty:"Hələ heç kim yazmayıb.",unanswered:"Cavab gözləyir",closed:"Bağlanıb",we:"Biz:",open:"Aç",openNamed:"{name}: söhbəti aç",unconfirmed:"(əlaqə təsdiqlənməyib)",answer:"Cavab",hint:"Cavab yazanın səhifəsində görünür və ona saytda bildiriş gedir.",hintGuest:"Qonaq cavabı yalnız yazdığı brauzerdə görür. Vacibdirsə, onunla yuxarıdakı əlaqə ilə də danışın.",send:"Cavabı göndər",close:"Söhbəti bağla",reopen:"Yenidən aç",delete:"Sil",deleteTitle:"Söhbət silinsin?",deleteText:"Bütün mesajlar həmişəlik silinəcək. Bunu yazan silinməsini istəyəndə edin."}},
act:["Komanda söhbəti oxundu","Komanda söhbətində cavab yazıldı","Komanda söhbəti bağlandı","Komanda söhbəti yenidən açıldı","Komanda söhbəti silindi"],target:"Komanda söhbəti",
legal:["Jeparla komandası ilə yazışma: mesajlarınız, istəsəniz əlavə etdiyiniz məhsul linki, komandanın cavabları; hesabsız yazanda adınız və yazdığınız telefon nömrəsi və ya e-poçt. Məqsəd: sualınıza cavab vermək. Yazışmanı yalnız siz və Jeparla komandası oxuya bilər; komandanın hər baxışı audit jurnalına yazılır.","Jeparla komandası ilə yazışma: hesabla yazılanda hesab silinənə qədər, hesabsız yazılanda son mesajdan sonra 1 il. Silinməsini istədiyiniz vaxt həmin yazışmada və ya aşağıdakı ünvanda istəyə bilərsiniz.","jeparla_team_chat: yalnız hesabsız Jeparla komandasına yazanda. Yazışmanızı bu brauzerdə açmaq üçün təsadüfi açardır, JavaScript onu oxuya bilmir (httpOnly), 1 il.","Bu brauzerdən komandaya yazıldığının qeydi (oxunmamış cavabı göstərmək üçün)."]},
en:{nav:"Write to Jeparla",pdp:"Write to Jeparla",TeamChat:{lang:"en",title:"Jeparla team",description:"Write to the Jeparla team: questions about the site, your account or your store.",write:"Write to us",unread:"Unread answers",contactText:"Ask about the site, your account or your store here. The answer will appear in the same chat.",back:"Back",log:"Chat with the Jeparla team",you:"You",team:"Jeparla team",intro:"You are writing to the Jeparla team, and a member of the team answers. For the price, size or delivery of a piece, write to the store with the WhatsApp button on the product page. Do not send card numbers or passwords.",older:"Earlier messages",loading:"Opening the chat",reload:"Try again",sent:"Sent",sending:"Sending",again:"Send again",received:"Automatic notice: your message reached the team. The answer will appear on this page.",aboutProduct:"Product: {name}",removeProduct:"Remove the product",stop:{title:"This is where we stopped",mine:"Your last message:",team:"The team's last answer:",waits:"There is no answer yet.",answered:"If you have another question, write it below.",closed:"The team closed this chat. It opens again when you write."},guest:{text:"Give your name and one way to reach you. You will see the answer in this browser.",name:"Your name",contact:"Phone or email",message:"Your message",send:"Send",required:"Fill in this field."}},
chats:{tabs:"Kinds of chats",productsTab:"Product chats",intro:"People who write to us, and sellers who add products by chat. Every chat you open is written to the audit log.",team:{tab:"Wrote to us",title:"Wrote to us",waiting:"{count, plural, =0 {Nobody is waiting for an answer.} one {# chat is waiting for an answer.} other {# chats are waiting for an answer.}}",filter:"Who wrote",from:{all:"All",stores:"Stores",customers:"Customers"},writer:{STORE:"Store",CUSTOMER:"Customer",GUEST:"Guest"},search:"Name or a word written",empty:"Nobody has written yet.",unanswered:"Waiting for an answer",closed:"Closed",we:"We:",open:"Open",openNamed:"{name}: open the chat",unconfirmed:"(contact not confirmed)",answer:"Answer",hint:"The answer appears on the writer's page, and they get a notification on the site.",hintGuest:"A guest sees the answer only in the browser they wrote from. If it matters, also use the contact above.",send:"Send the answer",close:"Close the chat",reopen:"Open again",delete:"Delete",deleteTitle:"Delete this chat?",deleteText:"All messages will be deleted for good. Do this when the writer asks for it."}},
act:["Team chat read","Answered in a team chat","Team chat closed","Team chat opened again","Team chat deleted"],target:"Team chat",
legal:["Chat with the Jeparla team: your messages, the product link if you attach one, the team's answers; without an account also your name and the phone number or email address you give. Purpose: to answer you. Only you and the Jeparla team can read it; every time the team opens it is written to the audit log.","Chat with the Jeparla team: with an account until the account is deleted, without one for 1 year after the last message. You can ask for it to be deleted at any time, in that chat or at the address below.","jeparla_team_chat: only when you write to the Jeparla team without an account. A random key that opens your chat in this browser; JavaScript cannot read it (httpOnly), 1 year.","A note that somebody wrote to the team from this browser (to show unread answers)."]},
ru:{nav:"Написать Jeparla",pdp:"Написать Jeparla",TeamChat:{lang:"ru",title:"Команда Jeparla",description:"Напишите команде Jeparla: вопросы о сайте, аккаунте и магазине.",write:"Напишите нам",unread:"Непрочитанные ответы",contactText:"Задайте здесь вопрос о сайте, аккаунте или своём магазине. Ответ появится в этой же переписке.",back:"Назад",log:"Переписка с командой Jeparla",you:"Вы",team:"Команда Jeparla",intro:"Вы пишете команде Jeparla, отвечает её сотрудник. О цене, размере и доставке изделия напишите магазину кнопкой WhatsApp на странице товара. Не отправляйте номера карт и пароли.",older:"Предыдущие сообщения",loading:"Переписка открывается",reload:"Проверить ещё раз",sent:"Отправлено",sending:"Отправляется",again:"Отправить ещё раз",received:"Автоматическое уведомление: команда получила ваше сообщение. Ответ появится на этой странице.",aboutProduct:"Товар: {name}",removeProduct:"Убрать товар",stop:{title:"На этом мы остановились",mine:"Ваше последнее сообщение:",team:"Последний ответ команды:",waits:"Ответа пока нет.",answered:"Если есть ещё вопрос, напишите ниже.",closed:"Команда закрыла эту переписку. Она откроется снова, когда вы напишете."},guest:{text:"Укажите имя и один способ с вами связаться. Ответ вы увидите в этом браузере.",name:"Ваше имя",contact:"Телефон или эл. почта",message:"Ваше сообщение",send:"Отправить",required:"Заполните это поле."}},
chats:{tabs:"Виды переписки",productsTab:"Переписка о товарах",intro:"Те, кто пишет нам, и продавцы, которые добавляют товары в переписке. Каждая открытая переписка записывается в журнал аудита.",team:{tab:"Написали нам",title:"Написали нам",waiting:"{count, plural, =0 {Никто не ждёт ответа.} one {# переписка ждёт ответа.} few {# переписки ждут ответа.} other {# переписок ждут ответа.}}",filter:"Кто написал",from:{all:"Все",stores:"Магазины",customers:"Покупатели"},writer:{STORE:"Магазин",CUSTOMER:"Покупатель",GUEST:"Гость"},search:"Имя или слово из текста",empty:"Пока никто не написал.",unanswered:"Ждёт ответа",closed:"Закрыта",we:"Мы:",open:"Открыть",openNamed:"{name}: открыть переписку",unconfirmed:"(контакт не подтверждён)",answer:"Ответ",hint:"Ответ появится на странице того, кто написал, и он получит уведомление на сайте.",hintGuest:"Гость видит ответ только в том браузере, из которого писал. Если это важно, свяжитесь с ним и по контакту выше.",send:"Отправить ответ",close:"Закрыть переписку",reopen:"Открыть снова",delete:"Удалить",deleteTitle:"Удалить переписку?",deleteText:"Все сообщения будут удалены навсегда. Делайте это, когда об этом просит тот, кто написал."}},
act:["Переписка с командой прочитана","Дан ответ в переписке с командой","Переписка с командой закрыта","Переписка с командой открыта снова","Переписка с командой удалена"],target:"Переписка с командой",
legal:["Переписка с командой Jeparla: ваши сообщения, ссылка на товар, если вы её прикрепили, ответы команды; без аккаунта также имя и указанный вами номер телефона или адрес почты. Цель: ответить на ваш вопрос. Читать её можете только вы и команда Jeparla; каждый просмотр командой записывается в журнал аудита.","Переписка с командой Jeparla: с аккаунтом до удаления аккаунта, без аккаунта 1 год после последнего сообщения. Попросить удалить её можно в любое время в самой переписке или по адресу ниже.","jeparla_team_chat: только если вы пишете команде Jeparla без аккаунта. Случайный ключ, который открывает вашу переписку в этом браузере; недоступен JavaScript (httpOnly), 1 год.","Отметка о том, что из этого браузера писали команде (чтобы показать непрочитанные ответы)."]}};
for(const l of ["az","en","ru"]){const x=T[l],f=`messages/${l}.json`,m=JSON.parse(fs.readFileSync(f,"utf8"));
 m.TeamChat=x.TeamChat;m.Merchant.nav.jeparla=x.nav;m.Pdp.teamChat=x.pdp;Object.assign(m.Admin.chats,x.chats);
 m.Admin.auditTarget.TEAM_CHAT=x.target;["VIEWED","ANSWERED","CLOSED","REOPENED","DELETED"].forEach((a,i)=>m.Admin.auditAction["TEAM_CHAT_"+a]=x.act[i]);
 fs.writeFileSync(f,JSON.stringify(m,null,2)+"\n");
 const g=`src/content/legal/${l}.json`,d=JSON.parse(fs.readFileSync(g,"utf8"));const c=d.privacy.sections.collected.items,r=d.privacy.sections.retention.items;
 c.splice(c.length-1,0,x.legal[0]);r.splice(5,0,x.legal[1]);d.cookies.sections.cookies.items.push(x.legal[2]);d.cookies.sections.storage.items.push(x.legal[3]);
 fs.writeFileSync(g,JSON.stringify(d,null,2)+"\n");}