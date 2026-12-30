import { USING_MOCK } from "@/lib/api/mode";
import { adminCall } from "@/lib/admin/live";
import { notFound, readId } from "@/lib/admin/server";
import { badRequest } from "@/lib/team-chat/server";

/** What the writer added after the message `after` (0: everything). The backend checks the role and audits it. */
export async function GET(request: Request, ctx: RouteContext<"/api/admin/team-chats/[id]/new">) {
  const id = readId((await ctx.params).id);
  if (id === null) return notFound();
  const after = Number(new URL(request.url).searchParams.get("after"));
  if (!Number.isSafeInteger(after) || after < 0) return badRequest();
  if (USING_MOCK) return Response.json([]);
  return adminCall(request, `/admin/team-chats/${id}/new?after=${after}`, { method: "GET" });
}
