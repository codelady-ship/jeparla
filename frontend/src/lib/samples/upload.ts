import { sendJson } from "@/lib/merchant/client";
import type { SampleImportResult } from "@/types/sample";

type Missing = SampleImportResult["stores"][number]["missing"][number];
type Slot = { key: string; url: string; method?: string; headers?: Record<string, string> };

/** One photo of a package: a short-lived address, the file straight to storage, then its place on the product. */
export async function sendPhoto(photo: Missing, file: File): Promise<boolean> {
  const path = `/api/admin/sample-stores/products/${photo.productId}/images`;
  const slot = await sendJson<Slot>("POST", `${path}/uploads`, {
    contentType: file.type,
    sizeBytes: file.size,
  });
  if (!slot.ok) return false;
  const put = await fetch(slot.data.url, {
    method: slot.data.method || "PUT",
    headers: slot.data.headers,
    body: file,
  }).catch(() => null);
  if (!put?.ok) return false;
  const { sha256, position, aiGenerated } = photo;
  const attached = await sendJson("POST", path, {
    key: slot.data.key,
    sha256,
    position,
    aiGenerated,
  });
  return attached.ok;
}
