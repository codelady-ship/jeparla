import { IMAGE_MAX_BYTES, IMAGE_TYPES } from "@/lib/merchant/images";

/** The photos of the admin's own files (#646), as they are published. */

/** The limit of the API for a product photo (`PhotoQuality`). */
const MIN_LONG_SIDE = 600;
const MIN_SHORT_SIDE = 300;

/** An Exif block that says only how the photo is turned. */
const turned = (orientation: number) =>
  // prettier-ignore
  Uint8Array.of(0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8,
    0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0);

/**
 * A JPEG without what a phone writes about itself, the place where the photo was taken above all. The picture is the
 * same byte for byte, so the same photo is always the same file.
 */
export function withoutPlace(jpeg: Uint8Array): Uint8Array[] {
  const parts = [jpeg.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= jpeg.length && jpeg[at] === 0xff && jpeg[at + 1] !== 0xda) {
    const marker = jpeg[at + 1];
    const end = at + 2 + ((jpeg[at + 2] << 8) | jpeg[at + 3]);
    const block = jpeg.subarray(at, end);
    if (marker === 0xe1) {
      const orientation = orientationOf(block);
      if (orientation > 1) parts.push(turned(orientation));
    } else if (marker !== 0xed) parts.push(block);
    if (end <= at + 2) break;
    at = end;
  }
  parts.push(jpeg.subarray(at));
  return parts;
}

function orientationOf(block: Uint8Array): number {
  if (String.fromCharCode(...block.subarray(4, 8)) !== "Exif" || block.length < 20) return 0;
  const view = new DataView(block.buffer, block.byteOffset + 10, block.length - 10);
  const little = view.getUint16(0) === 0x4949;
  const start = view.getUint32(4, little);
  if (start + 2 > view.byteLength) return 0;
  const count = view.getUint16(start, little);
  for (let i = 0; i < count; i++) {
    const entry = start + 2 + i * 12;
    if (entry + 12 > view.byteLength) return 0;
    if (view.getUint16(entry, little) === 0x112) {
      const value = view.getUint16(entry + 8, little);
      return value <= 8 ? value : 0;
    }
  }
  return 0;
}

/** Ready to upload; "small" under the site's limit, null when it is no photo a browser can read. */
export async function photoFile(file: File): Promise<File | "small" | null> {
  let blob: Blob = file;
  const type = file.type || (/\.jpe?g$/i.test(file.name) ? "image/jpeg" : "");
  if (type === "image/jpeg")
    blob = new Blob(withoutPlace(new Uint8Array(await file.arrayBuffer())) as BlobPart[], { type });
  else if (!(IMAGE_TYPES as readonly string[]).includes(type)) {
    // HEIC of an iPhone: only its own browser can read it.
    const { preparePhoto } = await import("@/lib/merchant/chat/photo");
    const ready = await preparePhoto(file);
    if (!ready) return null;
    blob = ready.blob;
  }
  if (blob.size > IMAGE_MAX_BYTES) return null;
  try {
    const { width, height, close } = await size(blob);
    close();
    if (Math.max(width, height) < MIN_LONG_SIDE || Math.min(width, height) < MIN_SHORT_SIDE)
      return "small";
  } catch {
    return null;
  }
  return new File([blob], file.name, { type: blob.type });
}

async function size(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  return { width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
}
