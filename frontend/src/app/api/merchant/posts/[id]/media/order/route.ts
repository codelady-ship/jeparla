import { forwardJson } from "@/lib/api/forward";

type Ctx = RouteContext<"/api/merchant/posts/[id]/media/order">;

/** PUT /api/v1/merchant/store/posts/{id}/media/order (#349): the photo order of one post. */
export async function PUT(request: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0)
    return Response.json({ error: "not_found" }, { status: 404 });
  return forwardJson(request, `/merchant/store/posts/${id}/media/order`, { method: "PUT" });
}
