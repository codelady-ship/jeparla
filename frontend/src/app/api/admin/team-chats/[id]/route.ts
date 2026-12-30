import { z } from "zod";
import { USING_MOCK } from "@/lib/api/mode";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";

/** Deletes a conversation for good, when its writer asks for it. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/team-chats/[id]">) {
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  const id = readId((await ctx.params).id);
  const read = await readAdmin(request, z.object({}), { live: true });
  if (read instanceof Response) return read;
  if (id === null) return notFound();
  return adminCall(request, `/admin/team-chats/${id}`, { method: "DELETE" });
}
