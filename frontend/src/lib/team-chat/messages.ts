import type { TeamMessage } from "@/types/team-chat";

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
