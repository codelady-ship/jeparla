import { api, USING_MOCK } from "@/lib/api";
import { forwardJson } from "@/lib/api/forward";
import { deleteAlert, putAlert } from "@/lib/api/mock/shopping";
import {
  limitReached,
  mockUser,
  notFound,
  productIdOf,
  readBody,
  targetSchema,
} from "@/lib/api/shopping-routes";

/**
 * Sets or replaces the price target of one product (#359, PUT /api/v1/price-alerts/{id}
 * {amount, currency}); 409 priceAlerts.limit past 100 targets.
 */
export async function PUT(request: Request, ctx: RouteContext<"/api/price-alerts/[id]">) {
  const id = productIdOf((await ctx.params).id);
  if (id === null) return notFound();
  const body = await readBody(request, targetSchema);
  if (body instanceof Response) return body;
  if (!USING_MOCK) return forwardJson(request, `/price-alerts/${id}`, { method: "PUT", body });
  const user = await mockUser();
  if (user instanceof Response) return user;
  const [product] = await api.getProductsByIds([id]);
  if (!product) return notFound();
  if (!putAlert(user, id, body)) return limitReached("priceAlerts.limit");
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/price-alerts/[id]">) {
  const id = productIdOf((await ctx.params).id);
  if (id === null) return notFound();
  if (!USING_MOCK) return forwardJson(request, `/price-alerts/${id}`, { method: "DELETE" });
  const user = await mockUser();
  if (user instanceof Response) return user;
  deleteAlert(user, id);
  return new Response(null, { status: 204 });
}
