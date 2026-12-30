import { z } from "zod";
import { USING_MOCK } from "@/lib/api/mode";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";

/** Closes a conversation or opens it again. */
export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/admin/team-chats/[id]/status">,
) {
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  const id = readId((await ctx.params).id);
  const read = await readAdmin(request, z.object({ open: z.boolean() }), { live: true });
  if (read instanceof Response) return read;
  if (id === null) return notFound();
  return adminCall(request, `/admin/team-chats/${id}/status`, { method: "PUT", body: read.data });
}
