import { forwardJson } from "@/lib/api/forward";
import { notFound, readId } from "@/lib/admin/server";

type Ctx = RouteContext<"/api/merchant/crm/expenses/[id]">;

/** PUT and DELETE /api/v1/merchant/crm/expenses/{id} (#362); the backend checks whose it is. */
async function forward(request: Request, ctx: Ctx, method: "PUT" | "DELETE") {
  const id = readId((await ctx.params).id);
  return id === null
    ? notFound()
    : forwardJson(request, `/merchant/crm/expenses/${id}`, { method });
}

export const PUT = (request: Request, ctx: Ctx) => forward(request, ctx, "PUT");
export const DELETE = (request: Request, ctx: Ctx) => forward(request, ctx, "DELETE");
