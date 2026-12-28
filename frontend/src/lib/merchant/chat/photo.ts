"use client";

import { DRAFT_PHOTO_MAX_BYTES, type DraftUpload, type MerchantDraft } from "@/lib/merchant/bulk";
import { sendJson } from "@/lib/merchant/client";
import { photoFault, photoStats, SAMPLE_SIDE, type PhotoFault } from "./quality";

/** Longest side sent: the catalog's largest size (docs/DESIGN.md), so a phone photo goes up in seconds. */
const SEND_SIDE = 2000;

export type PreparedPhoto = { blob: Blob; fault: PhotoFault | null };

function canvasOf(bitmap: ImageBitmap, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: maxSide === SAMPLE_SIDE });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  // A transparent PNG becomes a photo on white, not on black.
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

/**
 * Decodes the picked file once: measures it and makes the JPEG that is uploaded (its EXIF, such as the location, stays
 * on the phone). Null when the browser cannot read it.
 */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    const small = canvasOf(bitmap, SAMPLE_SIDE);
    const large = canvasOf(bitmap, SEND_SIDE);
    if (!small || !large) return null;
    const { width, height } = small.canvas;
    const stats = photoStats(small.ctx.getImageData(0, 0, width, height).data, width, height);
    const blob = await new Promise<Blob | null>((done) =>
      large.canvas.toBlob(done, "image/jpeg", 0.9),
    );
    if (!blob || blob.size > DRAFT_PHOTO_MAX_BYTES) return null;
    return { blob, fault: photoFault(bitmap, stats) };
  } finally {
    bitmap.close();
  }
}

/** Presign, PUT, confirm: the photo becomes a private draft of the store (#129). */
export async function uploadPhoto(
  blob: Blob,
  kind: "PHOTO" | "CAMERA",
): Promise<{ draft: MerchantDraft } | { error: string }> {
  const slot = await sendJson<DraftUpload>("POST", "/api/merchant/drafts/uploads", {
    kind,
    contentType: blob.type,
    sizeBytes: blob.size,
  });
  if (!slot.ok) return { error: slot.errors.form ?? "server" };
  const put = await fetch(slot.data.url, {
    method: slot.data.method || "PUT",
    headers: slot.data.headers,
    body: blob,
  }).catch(() => null);
  if (!put?.ok) return { error: "network" };
  const draft = await sendJson<MerchantDraft>("POST", "/api/merchant/drafts", {
    key: slot.data.key,
    kind,
  });
  return draft.ok ? { draft: draft.data } : { error: draft.errors.form ?? "server" };
}
