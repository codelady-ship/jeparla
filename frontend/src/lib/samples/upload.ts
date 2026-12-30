import { sendJson } from "@/lib/merchant/client";
import type { SampleImportResult } from "@/types/sample";

type Store = SampleImportResult["stores"][number];
type Slot = { key: string; url: string; method?: string; headers?: Record<string, string> };

/** One file of a package: a short-lived address, the file straight to storage, then its place on the product. */
async function send(path: string, file: File, contentType: string, place: object) {
  const slot = await sendJson<Slot>("POST", `${path}/uploads`, {
    contentType,
    sizeBytes: file.size,
  });
  if (!slot.ok) return false;
  const put = await fetch(slot.data.url, {
    method: slot.data.method || "PUT",
    headers: slot.data.headers,
    body: file,
  }).catch(() => null);
  if (!put?.ok) return false;
  return (await sendJson("POST", path, { key: slot.data.key, ...place })).ok;
}

const product = (id: number) => `/api/admin/sample-stores/products/${id}`;

export const sendPhoto = ({ productId, ...place }: Store["missing"][number], file: File) =>
  send(`${product(productId)}/images`, file, file.type, place);

/** The team's studio photo of a product that waits in the queue. */
export const sendStudioPhoto = (productId: number, file: File, aiGenerated: boolean) =>
  send(`/api/admin/intake/products/${productId}/images`, file, file.type, { aiGenerated });

export const sendVideo = ({ productId, ...place }: Store["missingVideos"][number], file: File) =>
  // Some computers do not know the type of an .mp4; the server checks the file itself.
  send(`${product(productId)}/video`, file, file.type || "video/mp4", place);
