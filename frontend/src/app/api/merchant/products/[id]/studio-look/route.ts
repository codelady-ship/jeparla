import { forwardJson } from "@/lib/api/forward";
import { USING_MOCK } from "@/lib/api/mode";
import { problemResponse } from "@/lib/api/problem";
import { userFetch } from "@/lib/auth/backend";
import { requestLocale } from "@/lib/auth/server";
import type { BackendProduct } from "@/lib/merchant/backend";

/**
 * Asks for the studio look (#119) of a product's first own photo after the chat sent it (#611). The backend decides:
 * quota, cost limit and "not configured" are its answers, passed on as they are.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/merchant/products/[id]/studio-look">,
) {
  const productId = Number((await ctx.params).id);
  if (!Number.isInteger(productId) || productId <= 0)
    return Response.json({ error: "not_found" }, { status: 404 });
  let sourceImageId: number | undefined;
  if (!USING_MOCK)
    try {
      const product = await userFetch<BackendProduct>(`/merchant/products/${productId}`, {
        canRefresh: true,
        locale: requestLocale(request),
      });
      sourceImageId = product.images.find((i) => !i.aiGenerated)?.id;
    } catch (e) {
      return problemResponse(e);
    }
  if (!USING_MOCK && !sourceImageId)
    return Response.json({ errors: { form: "ai.source_image" } }, { status: 400 });
  return forwardJson(request, "/merchant/ai/jobs", {
    status: 201,
    body: { productId, sourceImageId, kind: "STUDIO_LOOK" },
  });
}
