import { USING_MOCK } from "@/lib/api/mode";
import { photosDone } from "@/lib/admin/intake";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";

/**
 * POST: the admin prepared the single photos of a store that came until `until` (V79). Later ones
 * keep waiting. The backend refuses the admin's own store (403) and writes the audit log.
 * No sample-data version: nothing is pretended saved.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/admin/intake/[id]/photos-done">,
) {
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  const id = readId((await ctx.params).id);
  const read = await readAdmin(request, photosDone, { live: true });
  if (read instanceof Response) return read;
  if (id === null) return notFound();
  return adminCall(request, `/admin/intake/${id}/photos-done`, {
    body: read.data,
    pick: () => ({ done: true }),
  });
}
