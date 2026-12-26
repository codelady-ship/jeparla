import type { Declaration, DocumentKind } from "@/lib/api/account";
import { sendJson } from "./client";

type Upload = { key: string; url: string; method: string; headers: Record<string, string> };

export type DocumentTarget = {
  checkKind: "DOCUMENTS" | "EXPERTISE";
  kind: DocumentKind;
  productId: number | null;
};

/** `alreadySent`: the store has the same file already, waiting or verified. */
export type SendDocumentResult = { ok: true } | { ok: false; error: string; alreadySent?: boolean };

/**
 * Sends one verification document (#40): the file goes straight from the browser to the private
 * bucket through a short-lived presigned URL (never through a public link), then the API checks it
 * and records it with the declaration the seller confirmed. `error` is the key or sentence to show.
 */
export async function sendDocument(
  file: File,
  target: DocumentTarget,
  declaration: Declaration,
): Promise<SendDocumentResult> {
  const upload = await sendJson<Upload>("POST", "/api/merchant/documents/uploads", {
    ...target,
    fileName: file.name.slice(0, 200),
    contentType: file.type,
    sizeBytes: file.size,
  });
  if (!upload.ok) return { ok: false, error: upload.errors.form ?? "server" };
  const put = await fetch(upload.data.url, {
    method: upload.data.method || "PUT",
    headers: upload.data.headers,
    body: file,
  }).catch(() => null);
  if (!put?.ok) return { ok: false, error: "upload" };
  const confirmed = await sendJson("POST", "/api/merchant/documents", {
    key: upload.data.key,
    declarationAccepted: true,
    declarationVersion: declaration.version,
    declarationLanguage: declaration.language,
  });
  if (confirmed.ok) return { ok: true };
  const code = (confirmed.data as { code?: string } | undefined)?.code;
  return {
    ok: false,
    error: confirmed.errors.form ?? "server",
    ...(code === "verification.document_duplicate" && { alreadySent: true }),
  };
}
