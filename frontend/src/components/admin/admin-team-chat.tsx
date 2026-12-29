"use client";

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

/** Reads, answers and closes one conversation. `live`: the newest page, which also shows what comes in now. */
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
  const api = `/api/admin/team-chats/${chat.id}`;
  const last = messages.at(-1)?.seq ?? 0;

  const refresh = useCallback(async () => {
    const res = await fetch(`${api}/new?after=${last}`, { cache: "no-store" }).catch(() => null);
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
    const result = await sendJson("POST", `${api}/messages`, {
      id: answerId.current,
      text: answer,
    });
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
    const result = await sendJson("PUT", `${api}/status`, { open });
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
