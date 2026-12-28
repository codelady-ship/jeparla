import { revalidateTag } from "next/cache";
import { USING_MOCK } from "@/lib/api";
import { adminApi } from "@/lib/api/admin";
import { decideStore } from "@/lib/admin/live";
import { nextStatus } from "@/lib/admin/decisions";
import { MISSING_TAG, SAMPLES_TAG } from "@/lib/api/live";
import { conflict, notFound, readDecision } from "@/lib/admin/server";

/**
 * PATCH /api/v1/admin/stores/{id}/status: approve, reject, block or unblock a store.
 * Demo: checks the role and the transition and answers; nothing is stored.
 * Real API: the backend decides, logs and notifies the seller.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/stores/[id]">) {
  const read = await readDecision(request, (await ctx.params).id, { live: true });
  if (read instanceof Response) return read;
  const { id, decision } = read;
  if (!USING_MOCK) {
    const answer = await decideStore(request, id, decision);
    // An approved store takes the address of its sample page (#646), which answered "no such store" until now.
    if (answer.ok) for (const tag of [SAMPLES_TAG, MISSING_TAG]) revalidateTag(tag, { expire: 0 });
    return answer;
  }
  const item = await adminApi.store(id);
  if (!item) return notFound();
  const status = nextStatus("store", item.status, decision.action);
  if (!status) return conflict();
  return Response.json({ id, status, note: decision.reason || null });
}
