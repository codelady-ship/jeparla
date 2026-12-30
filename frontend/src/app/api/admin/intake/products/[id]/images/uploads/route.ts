import { z } from "zod";
import { notFound, readAdmin, readId } from "@/lib/admin/server";
import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/admin/intake/products/{id}/images/uploads (#646): a short-lived address for a studio photo. The backend checks the file. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/admin/intake/products/[id]/images/uploads">,
) {
  const read = await readAdmin(request, z.unknown(), { live: true });
  if (read instanceof Response) return read;
  const id = readId((await ctx.params).id);
  if (id === null) return notFound();
  return forwardJson(request, `/admin/intake/products/${id}/images/uploads`, { body: read.data });
}
