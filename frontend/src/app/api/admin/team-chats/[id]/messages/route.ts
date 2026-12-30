import { z } from "zod";
import { USING_MOCK } from "@/lib/api/mode";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";
import { TEXT_MAX } from "@/lib/team-chat/messages";

const message = z.object({ id: z.uuid(), text: z.string().trim().min(1).max(TEXT_MAX) });

/** The team's answer. No sample-data version: nothing is pretended sent. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/admin/team-chats/[id]/messages">,
) {
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  const id = readId((await ctx.params).id);
  const read = await readAdmin(request, message, { live: true });
  if (read instanceof Response) return read;
  if (id === null) return notFound();
  return adminCall(request, `/admin/team-chats/${id}/messages`, { body: read.data });
}
