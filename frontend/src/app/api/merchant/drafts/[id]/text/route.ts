import { forwardJson } from "@/lib/api/forward";

/** What the seller wrote about a photo in the chat (#611), kept with the private draft. */
export async function PUT(request: Request, ctx: RouteContext<"/api/merchant/drafts/[id]/text">) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0)
    return Response.json({ error: "not_found" }, { status: 404 });
  return forwardJson(request, `/merchant/drafts/${id}/text`, { method: "PUT" });
}
