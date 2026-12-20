import { forwardJson } from "@/lib/api/forward";
import { notFound, readId } from "@/lib/admin/server";

/** PUT /api/v1/admin/promo/influencers/{id} (#399): turn a code on or off. */
export async function PUT(
  request: Request,
  { params }: RouteContext<"/api/admin/promo/influencers/[id]">,
) {
  const id = readId((await params).id);
  if (id === null) return notFound();
  return forwardJson(request, `/admin/promo/influencers/${id}`, { method: "PUT" });
}
