/**
 * Store posts (#349): photos or one video on the store profile. Same limits as the API's
 * StorePostService, which checks every stored file again (magic bytes, container, codec,
 * duration, size); these only save the seller a wasted upload and say why at once.
 */
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from "./images";

export const POST_PHOTO_TYPES = IMAGE_TYPES;
export const POST_PHOTO_MAX_BYTES = IMAGE_MAX_BYTES;
export const POST_MAX_PHOTOS = 10;
/** MP4 with H.264 only: it plays in every browser without a plugin. */
export const POST_VIDEO_TYPES = ["video/mp4"] as const;
export const POST_VIDEO_MAX_BYTES = 30 * 1024 * 1024;
export const POST_VIDEO_MIN_SECONDS = 15;
export const POST_VIDEO_MAX_SECONDS = 60;
/** A phone writes a few frames more or less than it says; the API allows the same half second. */
const SLACK_MS = 500;
export const POST_CAPTION_MAX = 300;
/** Recommended frame (guideline only, not enforced): vertical 9:16. */
export const POST_VIDEO_WIDTH = 1080;
export const POST_VIDEO_HEIGHT = 1920;

export type PostFileProblem =
  "badType" | "photoTooBig" | "videoTooBig" | "videoTooShort" | "videoTooLong";

export type PostSelectionProblem = "empty" | "mixed" | "tooManyPhotos" | "twoVideos";

export const isPostPhotoType = (type: string) =>
  (POST_PHOTO_TYPES as readonly string[]).includes(type);
export const isPostVideoType = (type: string) =>
  (POST_VIDEO_TYPES as readonly string[]).includes(type);

/**
 * Why one picked file cannot be in a post, or null. `durationSeconds` is what the browser read
 * for a video; null when it cannot tell, and then the API decides.
 */
export function postFileProblem(
  file: { type: string; size: number },
  durationSeconds: number | null = null,
): PostFileProblem | null {
  if (isPostPhotoType(file.type)) return file.size > POST_PHOTO_MAX_BYTES ? "photoTooBig" : null;
  if (!isPostVideoType(file.type)) return "badType";
  if (file.size > POST_VIDEO_MAX_BYTES) return "videoTooBig";
  if (durationSeconds !== null) {
    const ms = durationSeconds * 1000;
    if (ms < POST_VIDEO_MIN_SECONDS * 1000 - SLACK_MS) return "videoTooShort";
    if (ms > POST_VIDEO_MAX_SECONDS * 1000 + SLACK_MS) return "videoTooLong";
  }
  return null;
}

/** Why a set of files cannot be one post: 1 to 10 photos, or exactly one video, never mixed. */
export function postSelectionProblem(files: { type: string }[]): PostSelectionProblem | null {
  if (files.length === 0) return "empty";
  const videos = files.filter((f) => isPostVideoType(f.type)).length;
  if (videos > 0 && videos < files.length) return "mixed";
  if (videos > 1) return "twoVideos";
  if (videos === 0 && files.length > POST_MAX_PHOTOS) return "tooManyPhotos";
  return null;
}

/** The caption as sent: trimmed, null when blank. */
export function normalizeCaption(caption: string): string | null {
  const v = caption.trim();
  return v === "" ? null : v;
}

export const captionTooLong = (caption: string) => caption.trim().length > POST_CAPTION_MAX;

// ---------------------------------------------------------------- Instagram

const HANDLE = /^[A-Za-z0-9._]{1,30}$/;
/** Instagram paths that are not a profile. */
const RESERVED = new Set(["p", "reel", "reels", "explore", "stories", "accounts", "tv", "direct"]);
const URL_FORM = /^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#]+)\/?(?:[?#].*)?$/i;

const validHandle = (h: string) =>
  HANDLE.test(h) &&
  !h.startsWith(".") &&
  !h.endsWith(".") &&
  !h.includes("..") &&
  !RESERVED.has(h.toLowerCase());

/**
 * The bare handle of "@handle" or an instagram.com profile link (same rule as the API):
 * "" for an empty field (clears it), null when the text is neither.
 */
export function parseInstagram(input: string): string | null {
  const v = input.trim();
  if (v === "") return "";
  if (v.startsWith("@")) return validHandle(v.slice(1)) ? v.slice(1) : null;
  const m = URL_FORM.exec(v);
  return m && validHandle(m[1]) ? m[1] : null;
}

export const instagramUrl = (handle: string) => `https://www.instagram.com/${handle}/`;

/** What the profile field shows for a saved value: "@handle", or "" when none. */
export function instagramField(saved: string | null | undefined): string {
  const v = (saved ?? "").trim();
  if (v === "") return "";
  return `@${parseInstagram(v) || v.replace(/^@/, "")}`;
}

// ---------------------------------------------------------------- formatting

/** "0:42" for a clip of 41.6 seconds. */
export function postClipLength(durationMs: number): string {
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
