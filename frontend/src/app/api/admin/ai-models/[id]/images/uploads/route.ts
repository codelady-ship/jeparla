import { z } from "zod";
import { USING_MOCK } from "@/lib/api";
import { forwardJson } from "@/lib/api/forward";
import { modelUploadSchema } from "@/lib/admin/ai-models";
import { notFound, readAdmin, readId } from "@/lib/admin/server";

/**
 * POST /api/v1/admin/ai-models/{id}/images/uploads (#130): a short-lived presigned URL
 * for one reference photo. The browser sends the file straight to storage, then attaches it.
 * The sample data has no storage (#318): the "upload" goes to PUT below, which drops the file.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/admin/ai-models/[id]/images/uploads">,
) {
  const read = await readAdmin(request, modelUploadSchema, { live: true });
  if (read instanceof Response) return read;
  const id = readId((await ctx.params).id);
  if (id === null) return notFound();
  if (USING_MOCK) {
    return Response.json({
      key: `sample/ai-models/${id}/${crypto.randomUUID()}`,
      url: `/api/admin/ai-models/${id}/images/uploads`,
      method: "PUT",
      headers: { "Content-Type": read.data.contentType },
    });
  }
  return forwardJson(request, `/admin/ai-models/${id}/images/uploads`, { body: read.data });
}

/** Sample data only: stands in for the storage PUT; the file is read and dropped. */
export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/admin/ai-models/[id]/images/uploads">,
) {
  if (!USING_MOCK) return notFound();
  const read = await readAdmin(request, z.unknown(), { live: true });
  if (read instanceof Response) return read;
  if (readId((await ctx.params).id) === null) return notFound();
  return new Response(null, { status: 204 });
}
