import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/http";
import { visitorHeaders } from "@/lib/api/live";
import { USING_MOCK } from "@/lib/api/mode";
import { problemResponse } from "@/lib/api/problem";
import { readBody } from "@/lib/api/shopping-routes";
import { userFetch } from "@/lib/auth/backend";
import { requestLocale } from "@/lib/auth/server";
import { MAX_REPORT_MESSAGE, REPORT_REASONS } from "@/lib/report";

const schema = z.object({
  productId: z.number().int().positive(),
  reason: z.enum(REPORT_REASONS),
  message: z.string().trim().max(MAX_REPORT_MESSAGE).optional(),
});

/**
 * A complaint about a product (#541, POST /api/v1/products/{id}/reports). No account is needed; a
 * signed-in buyer's report carries the account. The visitor headers go along, so the backend's
 * hourly limits count each visitor: 429 over them. The sample data has no queue: 204.
 */
export async function POST(request: Request) {
  const body = await readBody(request, schema);
  if (body instanceof Response) return body;
  const sent = new Response(null, { status: 204 });
  if (USING_MOCK) return sent;
  const { productId, reason, message } = body;
  const path = `/products/${productId}/reports`;
  try {
    const options = {
      method: "POST" as const,
      body: { reason, ...(message && { message }) },
      locale: requestLocale(request),
      headers: await visitorHeaders(),
    };
    try {
      await userFetch(path, { ...options, canRefresh: true });
    } catch (e) {
      // A guest, or a session that has ended.
      if (!(e instanceof ApiError && e.status === 401)) throw e;
      await apiFetch(path, options);
    }
    return sent;
  } catch (e) {
    return problemResponse(e);
  }
}
