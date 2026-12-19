import { USING_MOCK } from "@/lib/api";
import { adminApi } from "@/lib/api/admin";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";
import { planSchema, type PlanPeriod } from "@/lib/store-plan";

/**
 * PUT /api/v1/admin/stores/{id}/plan (#397): the plan and the day it ends; closes the seller's
 * open request. Demo: checks and answers, nothing is stored.
 */
export async function PUT(request: Request, ctx: RouteContext<"/api/admin/stores/[id]/plan">) {
  const read = await readAdmin(request, planSchema, { live: true });
  if (read instanceof Response) return read;
  const id = readId((await ctx.params).id);
  if (id === null) return notFound();
  if (!USING_MOCK)
    return adminCall<PlanPeriod>(request, `/admin/stores/${id}/plan`, {
      method: "PUT",
      body: read.data,
    });
  if (!(await adminApi.store(id))) return notFound();
  const { plan, planEndsOn } = read.data;
  return Response.json({ plan, planEndsOn, planRequestedAt: null } satisfies PlanPeriod);
}
