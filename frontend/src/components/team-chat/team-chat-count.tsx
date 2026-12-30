"use client";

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
