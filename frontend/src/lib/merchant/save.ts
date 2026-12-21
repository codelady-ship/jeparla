import { api } from "@/lib/api";
import { ApiError } from "@/lib/api/http";
import { userFetch } from "@/lib/auth/backend";
import type { ProductStatus } from "@/types/api";
import { EVIDENCE_KINDS, type ProductInput } from "@/types/merchant";
import {
  backendImageId,
  dataUrlBytes,
  draftImageId,
  toProductRequest,
  type BackendProduct,
  type ImageUpload,
} from "./backend";
import { problemResponse } from "@/lib/api/problem";
import { FITTED_PREFIX } from "./images";
import { tryOnStart } from "./on-model";

/** Whether the on-model job of a picked model was queued (#315). */
export type OnModelStart = "queued" | "not_started";

/** Error codes of a photo the seller has to take again (#398). */
const RETAKE = ["merchant.image_blurry", "merchant.image_too_small"];

/**
 * The product is saved, but the API refused some of its photos (#398). The form keeps `productId`
 * and `attached` (form photo id to saved photo id), so the next save changes this product instead
 * of creating a second one, and does not upload the accepted photos again.
 */
export class PhotosRefused extends Error {
  constructor(
    readonly productId: number,
    readonly attached: Record<string, number>,
    /** Form photo id to the API's text, in the seller's language. */
    readonly refused: Record<string, string>,
  ) {
    super(`${Object.keys(refused).length} photos refused`);
    this.name = "PhotosRefused";
  }
}

/** {@link problemResponse} of the save routes, with the refused photos. */
export function saveProblem(e: unknown): Response {
  if (!(e instanceof PhotosRefused)) return problemResponse(e);
  const { productId, attached, refused } = e;
  return Response.json(
    { errors: { images: Object.values(refused)[0] }, productId, attached, refused },
    { status: 400 },
  );
}

/**
 * Saves the product form to the backend from a route handler: create or update, then the
 * photos (new ones go through a presigned upload into private staging and are attached, i.e.
 * checked and published by the API; removed ones are deleted; the order is the form's), then
 * "send to review" when asked. Every call carries the seller's token; the backend checks
 * ownership and the status rules.
 */
export async function saveProduct(
  intent: "DRAFT" | "REVIEW",
  input: ProductInput,
  id: number | null,
  locale: string,
): Promise<{
  id: number;
  status: ProductStatus;
  /** Sent while the store is being checked (V79): a draft that goes to review by itself. */
  reviewRequested: boolean;
  onModel?: OnModelStart;
}> {
  const call = <T>(path: string, options: Parameters<typeof userFetch>[1] = {}) =>
    userFetch<T>(path, { canRefresh: true, locale, ...options });
  const categories = await api.listCategories();
  const existing = id === null ? null : await call<BackendProduct>(`/merchant/products/${id}`);
  const body = toProductRequest(input, categories, existing);
  const saved =
    id === null
      ? await call<BackendProduct>("/merchant/products", {
          method: "POST",
          body,
          headers: { "Idempotency-Key": crypto.randomUUID() },
        })
      : await call<BackendProduct>(`/merchant/products/${id}`, { method: "PUT", body });

  /** Presigned upload into private staging, then the file itself; returns the upload key. */
  const putFile = async (path: string, file: { type: string; bytes: Uint8Array }) => {
    const upload = await call<ImageUpload>(path, {
      method: "POST",
      body: { contentType: file.type, sizeBytes: file.bytes.byteLength },
    });
    const put = await fetch(upload.url, {
      method: upload.method || "PUT",
      headers: upload.headers,
      body: new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: file.type }),
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    if (!put?.ok) throw new ApiError(502, "PUT image upload", "storage.upload_failed");
    return upload;
  };

  // Photos. The picked AI model (#315) goes with every new photo; the API acts on it only for the
  // product's first original photo and queues the on-model image after that photo is saved.
  const tryOn = input.tryOnModelId ? { tryOnModelId: input.tryOnModelId } : {};
  const keep = new Set(input.images.map((img) => backendImageId(img.id)).filter((v) => v !== null));
  for (const img of saved.images) {
    if (!keep.has(img.id))
      await call(`/merchant/products/${saved.id}/images/${img.id}`, { method: "DELETE" });
  }
  const order: number[] = [];
  const attachedIds: Record<string, number> = {};
  const refused: Record<string, string> = {};
  /** Attaches one photo; a blurry or too small one is noted and the others still go. */
  const attach = async (formId: string, path: string, body: object) => {
    try {
      // The API reads and measures the file first (#398): longer than an ordinary call.
      const { id: imageId } = await call<{ id: number }>(`/merchant/products/${saved.id}${path}`, {
        method: "POST",
        body: { ...body, altAz: input.name.trim().slice(0, 200), ...tryOn },
        timeoutMs: 15_000,
      });
      order.push(imageId);
      attachedIds[formId] = imageId;
    } catch (e) {
      if (!(e instanceof ApiError) || !e.code || !RETAKE.includes(e.code)) throw e;
      refused[formId] = e.detail ?? e.code;
    }
  };
  for (const img of input.images) {
    const stored = backendImageId(img.id);
    if (stored !== null) {
      order.push(stored);
      continue;
    }
    // A photo from a draft (#109) is already in private storage: the API copies it over.
    const draftId = draftImageId(img.id);
    if (draftId !== null) {
      await attach(img.id, "/images/from-draft", { draftId });
      continue;
    }
    const file = dataUrlBytes(img.url);
    if (!file) continue;
    const upload = await putFile(`/merchant/products/${saved.id}/images/uploads`, file);
    await attach(img.id, "/images", {
      key: upload.key,
      ...(img.id.startsWith(FITTED_PREFIX) ? { processed: true } : {}),
      // An AI photo is stored with aiGenerated=true (#501); buyers see no mark (#503).
      ...(img.aiGenerated ? { aiGenerated: true } : {}),
    });
  }
  if (Object.keys(refused).length > 0) throw new PhotosRefused(saved.id, attachedIds, refused);
  if (order.length > 1)
    await call(`/merchant/products/${saved.id}/images/order`, {
      method: "PUT",
      body: { imageIds: order },
    });

  // Hallmark and label photos (#106): a new one replaces the stored one and waits for the
  // admin check; a removed one is deleted. Bijouterie has no hallmark (the API refuses it).
  const stored = new Map((saved.evidencePhotos ?? []).map((e) => [e.kind, e]));
  for (const kind of EVIDENCE_KINDS) {
    const wanted =
      kind === "HALLMARK" && saved.materialKind === "FASHION" ? undefined : input.evidence?.[kind];
    if (!wanted) {
      if (stored.has(kind))
        await call(`/merchant/products/${saved.id}/evidence/${kind}`, { method: "DELETE" });
      continue;
    }
    const file = dataUrlBytes(wanted.url);
    if (!file) continue;
    const upload = await putFile(`/merchant/products/${saved.id}/evidence/${kind}/uploads`, file);
    await call(`/merchant/products/${saved.id}/evidence/${kind}`, {
      method: "PUT",
      body: { key: upload.key },
    });
  }

  // With a picked model (#315) the API queued the on-model job while attaching the first photo,
  // unless the quota, the budget, the model or the audience said no: say which, not nothing.
  let onModel: OnModelStart | undefined;
  if (input.tryOnModelId) {
    const jobs = await call<{ kind: string }[]>("/merchant/ai/jobs", {
      query: { productId: saved.id },
    }).catch(() => null);
    // A failed read says nothing about the job: no "did not start" then.
    onModel = tryOnStart(jobs);
  }

  // A new photo or hallmark may have sent a live product back to review after the PUT.
  let now = await call<BackendProduct>(`/merchant/products/${saved.id}`);
  if (intent === "REVIEW" && now.status !== "IN_REVIEW" && now.status !== "APPROVED")
    now = await call<BackendProduct>(`/merchant/products/${saved.id}/status`, {
      method: "PATCH",
      body: { status: "IN_REVIEW" },
    });
  return {
    id: saved.id,
    status: now.status,
    reviewRequested: now.status === "DRAFT" && Boolean(now.reviewRequestedAt),
    onModel,
  };
}
