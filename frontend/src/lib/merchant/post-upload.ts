"use client";

import { sendJson } from "./client";
import type { StorePost } from "@/types/api";

/** A presigned upload as the API hands it out (ImageUploadDto). */
export type PostUpload = {
  key: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  expiresAt: string;
  maxBytes: number;
};

/** An error key of Merchant.posts.errors / Merchant.errors, or the backend's own sentence. */
export type UploadFailure = { ok: false; error: string };

/** Length of a local video in seconds as the browser reads it; null when it cannot tell. */
export function videoDuration(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const probe = document.createElement("video");
    let settled = false;
    const done = (seconds: number | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    probe.preload = "metadata";
    probe.muted = true;
    probe.onloadedmetadata = () => done(Number.isFinite(probe.duration) ? probe.duration : null);
    probe.onerror = () => done(null);
    setTimeout(() => done(null), 5000);
    probe.src = url;
  });
}

/**
 * A JPEG of one early frame of the video (the poster buyers see before they press play), drawn
 * in the browser. Null when the browser cannot decode the clip; the post is then published
 * without a poster.
 */
export function capturePoster(file: Blob, atSeconds = 1): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const done = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(atSeconds, Math.max(0, (video.duration || 0) / 2));
    };
    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx || !canvas.width || !canvas.height) return done(null);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => done(blob), "image/jpeg", 0.85);
    };
    video.onerror = () => done(null);
    setTimeout(() => done(null), 10_000);
    video.src = url;
  });
}

/** PUT of the file to the presigned URL with upload progress (0..1). */
export function putWithProgress(
  upload: PostUpload,
  file: Blob,
  onProgress: (fraction: number) => void,
): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open(upload.method || "PUT", upload.url);
    for (const [name, value] of Object.entries(upload.headers ?? {})) {
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.ontimeout = () => resolve(false);
    xhr.timeout = 120_000;
    xhr.send(file);
  });
}

/** Presign then PUT one file; returns its storage key. */
export async function uploadPostFile(
  file: Blob,
  onProgress: (fraction: number) => void,
): Promise<{ ok: true; key: string } | UploadFailure> {
  const slot = await sendJson<PostUpload>("POST", "/api/merchant/posts/uploads", {
    contentType: file.type,
    sizeBytes: file.size,
  });
  if (!slot.ok) return { ok: false, error: slot.errors.form ?? "server" };
  const put = await putWithProgress(slot.data, file, onProgress);
  return put ? { ok: true, key: slot.data.key } : { ok: false, error: "upload" };
}

/** Publishes uploaded keys as one post. */
export async function publishPost(body: {
  keys: string[];
  posterKey: string | null;
  caption: string | null;
  aiGenerated: boolean;
}): Promise<{ ok: true; post: StorePost } | UploadFailure> {
  const res = await sendJson<StorePost>("POST", "/api/merchant/posts", body);
  if (res.ok) return { ok: true, post: res.data };
  return { ok: false, error: res.errors.form ?? res.errors.caption ?? "server" };
}
