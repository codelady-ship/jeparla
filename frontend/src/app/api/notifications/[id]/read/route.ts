import { forwardJson } from "@/lib/api/forward";

/** Marks one notification of the signed-in user read; someone else's is 404 on the backend. */
export async function POST(request: Request, ctx: RouteContext<"/api/notifications/[id]/read">) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0)
    return Response.json({ errors: { form: "notFound" } }, { status: 404 });
  return forwardJson(request, `/notifications/${id}/read`, { body: {} });
}
