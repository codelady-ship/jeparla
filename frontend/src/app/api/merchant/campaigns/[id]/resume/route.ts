import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/merchant/campaigns/{id}/resume (#360): the backend checks the owner. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/merchant/campaigns/[id]/resume">,
) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0)
    return Response.json({ errors: { form: "server" } }, { status: 404 });
  return forwardJson(request, `/merchant/campaigns/${id}/resume`, { body: {} });
}
