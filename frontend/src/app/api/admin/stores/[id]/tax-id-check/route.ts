import { USING_MOCK } from "@/lib/api";
import { adminApi } from "@/lib/api/admin";
import { adminCall } from "@/lib/admin/live";
import { conflict, notFound, readAdmin, readId } from "@/lib/admin/server";
import { taxIdCheckSchema, type TaxIdCheck } from "@/lib/admin/tax-id-check";

/**
 * POST /api/v1/admin/stores/{id}/tax-id-check (#478): an admin confirms the VOEN the seller changed.
 * 409 when it has changed again. Demo: checks and answers, nothing is stored.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/admin/stores/[id]/tax-id-check">,
) {
  const read = await readAdmin(request, taxIdCheckSchema, { live: true });
  if (read instanceof Response) return read;
  const id = readId((await ctx.params).id);
  if (id === null) return notFound();
  if (!USING_MOCK)
    return adminCall<TaxIdCheck>(request, `/admin/stores/${id}/tax-id-check`, {
      body: read.data,
      // Only this field: the row in the panel has its own names for the others.
      pick: ({ taxIdNeedsCheck }) => ({ taxIdNeedsCheck }),
    });
  const store = await adminApi.store(id);
  if (!store) return notFound();
  if (store.taxId !== read.data.taxId) return conflict();
  return Response.json({ taxIdNeedsCheck: false } satisfies TaxIdCheck);
}
