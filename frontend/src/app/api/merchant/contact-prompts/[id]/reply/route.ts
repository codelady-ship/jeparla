import { forwardJson } from "@/lib/api/forward";

/** The own store's reply to a question (#361); an empty one brings the suggestion back. */
export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/merchant/contact-prompts/[id]/reply">,
) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return new Response(null, { status: 404 });
  return forwardJson(request, `/merchant/contact-prompts/${id}/reply`, { method: "PUT" });
}
