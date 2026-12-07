import { forwardJson } from "@/lib/api/forward";

type Ctx = RouteContext<"/api/merchant/posts/[id]">;

const postId = async (ctx: Ctx) => {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
};

/** DELETE /api/v1/merchant/store/posts/{id} (#349): another store's post is 403 in the backend. */
export async function DELETE(request: Request, ctx: Ctx) {
  const id = await postId(ctx);
  if (id === null) return Response.json({ error: "not_found" }, { status: 404 });
  return forwardJson(request, `/merchant/store/posts/${id}`, { method: "DELETE" });
}
