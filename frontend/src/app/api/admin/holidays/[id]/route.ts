import { USING_MOCK } from "@/lib/api";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";
import { holidaySchema } from "@/lib/admin/settings";

/** PUT /api/v1/admin/holidays/{id} (#360): change or hide. Demo: nothing is stored. */
export async function PUT(request: Request, ctx: RouteContext<"/api/admin/holidays/[id]">) {
  const read = await readAdmin(request, holidaySchema, { live: true });
  if (read instanceof Response) return read;
  const id = readId((await ctx.params).id);
  if (id === null) return notFound();
  if (!USING_MOCK)
    return adminCall(request, `/admin/holidays/${id}`, { method: "PUT", body: read.data });
  return Response.json({ id, ...read.data });
}
