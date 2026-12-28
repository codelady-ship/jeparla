import type { KeptMessage } from "./log";
import { emptyChat, type ChatState } from "./machine";
import type { Stop } from "./stop";
import { cutUploads } from "./store";

/** The chat on the server (#632): GET /merchant/chat, /merchant/chat/messages and POST /merchant/chat/sync. */
export type RemoteMessage = KeptMessage & { seq: number };
export type RemoteChat = {
  /** Of the saved state; 0 before the first save. */
  version: number;
  state: ChatState | null;
  /** Since the last day on which the seller wrote, oldest first. */
  messages: RemoteMessage[];
  hasOlder: boolean;
};
export type RemoteHistory = Pick<RemoteChat, "messages" | "hasOlder">;

export type SyncBody = {
  storeId: number;
  device: string;
  baseVersion: number;
  messages: KeptMessage[];
  state: ChatState | null;
  stop: Stop | null;
};
export type SyncAnswer =
  | { ok: true; version: number; stored: boolean }
  /** 0: no connection, or an answer that is not the API's. */
  | { ok: false; status: number };

/** Longer than this and the chat opens with what this browser has. */
const OPEN_MS = 5_000;
/** The browser lets a closing page send at most 64 KB. */
const KEEPALIVE_MAX = 60_000;

async function read<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(path, { cache: "no-store", signal });
    const data = res.ok ? ((await res.json()) as T & { messages?: unknown }) : null;
    return data && Array.isArray(data.messages) ? data : null;
  } catch {
    return null;
  }
}

/** Null when the server could not be reached. */
export async function readChat(): Promise<RemoteChat | null> {
  const chat = await read<RemoteChat>("/api/merchant/chat", AbortSignal.timeout(OPEN_MS));
  const s = chat?.state;
  // A state of another version of the site is not taken apart here.
  if (chat && s)
    chat.state =
      s.version === 1 && Array.isArray(s.items) && s.photos
        ? cutUploads({ ...emptyChat(), ...s, messages: [] })
        : null;
  return chat;
}

export const readOlder = (before: number) =>
  read<RemoteHistory>(`/api/merchant/chat/messages?before=${before}`);

export async function sendChat(body: SyncBody, closing = false): Promise<SyncAnswer> {
  const text = JSON.stringify(body);
  try {
    const res = await fetch("/api/merchant/chat/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: text,
      keepalive: closing && text.length < KEEPALIVE_MAX,
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as { version?: unknown; stored?: unknown };
    return typeof data.version === "number" && typeof data.stored === "boolean"
      ? { ok: true, version: data.version, stored: data.stored }
      : { ok: false, status: 0 };
  } catch {
    return { ok: false, status: 0 };
  }
}
