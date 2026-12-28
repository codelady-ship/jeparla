"use client";

import { sendJson } from "@/lib/merchant/client";
import { onForget } from "./forget";
import type { ChatEvent, ChatState } from "./machine";
import { uploadPhoto } from "./photo";
import type { ChatSession } from "./session";

export type LocalPhoto = { blob: Blob; url: string; kind: "PHOTO" | "CAMERA" };

/** Photos picked in this page view, by key. They live outside React, so leaving the page does not stop an upload. */
export const localPhotos = new Map<string, LocalPhoto>();

const AT_ONCE = 3;
const queue: (() => Promise<void>)[] = [];
let running = 0;
/** Signed out: a waiting photo must not go to the account that signs in next. */
onForget(() => {
  queue.length = 0;
  localPhotos.forEach((p) => URL.revokeObjectURL(p.url));
  localPhotos.clear();
});
function next() {
  while (running < AT_ONCE && queue.length > 0) {
    running++;
    void queue.shift()!().finally(() => {
      running--;
      next();
    });
  }
}

/** Photos of pieces still in the chat, and those that wait for "a correction or a new product". */
const usedKeys = (s: ChatState) =>
  new Set([
    ...s.items.flatMap((i) => i.photos),
    ...(s.group?.photos ?? []),
    ...(s.question?.kind === "conflict" ? (s.question.photos ?? []) : []),
  ]);

export const forget = (draftId: number) =>
  void sendJson("DELETE", `/api/merchant/drafts/${draftId}`, undefined);

/** Sends the photos in the background, three at a time; one taken out meanwhile is deleted again. */
export function upload(session: ChatSession, keys: string[], onError: (error: string) => void) {
  for (const key of keys) {
    const photo = localPhotos.get(key);
    if (!photo) continue;
    session.dispatch({ type: "uploading", key });
    queue.push(async () => {
      if (!usedKeys(session.get()).has(key)) return;
      const result = await uploadPhoto(photo.blob, photo.kind);
      if ("error" in result) {
        session.dispatch({ type: "uploadFailed", key });
        onError(result.error);
      } else if (usedKeys(session.get()).has(key))
        session.dispatch({ type: "uploaded", key, draftId: result.draft.id });
      else forget(result.draft.id);
    });
  }
  next();
}

/** Drafts without a photo of pieces that are still open. */
const notes = (s: ChatState) => s.items.flatMap((i) => (i.noteId && !i.sent ? [i.noteId] : []));

/** A step of the chat; drafts of what the seller took out are deleted on the server too. */
export function act(session: ChatSession, event: ChatEvent): ChatState {
  const before = session.get();
  const after = session.dispatch(event);
  // "No" to the photos of an earlier visit leaves them where they are, on the photo import page.
  if (before.question?.kind === "restore") return after;
  const kept = notes(after);
  for (const id of notes(before)) if (!kept.includes(id)) forget(id);
  const used = usedKeys(after);
  for (const key of usedKeys(before)) {
    const photo = before.photos[key];
    if (!used.has(key) && photo?.draftId && !photo.imageId) forget(photo.draftId);
  }
  return after;
}
