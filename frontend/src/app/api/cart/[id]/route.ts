import { api, USING_MOCK } from "@/lib/api";
import { forwardJson } from "@/lib/api/forward";
import { deleteCart, putCart } from "@/lib/api/mock/shopping";
import { limitReached, mockUser, notFound, productIdOf } from "@/lib/api/shopping-routes";

/**
 * Adds or removes one product in the signed-in buyer's cart (#359). The backend keeps the
 * price of that moment and answers 409 cart.limit past 100 items.
 */
async function handle(
  request: Request,
  ctx: RouteContext<"/api/cart/[id]">,
  method: "PUT" | "DELETE",
) {
  const id = productIdOf((await ctx.params).id);
  if (id === null) return notFound();
  if (!USING_MOCK)
    return forwardJson(request, `/cart/${id}`, {
      method,
      body: method === "PUT" ? null : undefined,
    });
  const user = await mockUser();
  if (user instanceof Response) return user;
  if (method === "DELETE") {
    deleteCart(user, id);
    return new Response(null, { status: 204 });
  }
  const [product] = await api.getProductsByIds([id]);
  if (!product) return notFound();
  if (!putCart(user, id, product.priceFrom)) return limitReached("cart.limit");
  return new Response(null, { status: 204 });
}

export const PUT = (request: Request, ctx: RouteContext<"/api/cart/[id]">) =>
  handle(request, ctx, "PUT");

export const DELETE = (request: Request, ctx: RouteContext<"/api/cart/[id]">) =>
  handle(request, ctx, "DELETE");
