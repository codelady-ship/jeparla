import { api, USING_MOCK } from "@/lib/api";
import { forwardGet, forwardJson } from "@/lib/api/forward";
import { cartIds, cartRows, importCart } from "@/lib/api/mock/shopping";
import { importSchema, mockUser, readBody } from "@/lib/api/shopping-routes";

/** The signed-in buyer's cart, newest first (#359, GET /api/v1/cart). */
export async function GET(request: Request) {
  if (!USING_MOCK) return forwardGet(request, "/cart");
  const user = await mockUser();
  if (user instanceof Response) return user;
  const ids = cartIds(user);
  return Response.json(cartRows(user, ids.length ? await api.getProductsByIds(ids) : []));
}

/**
 * Merges this browser's cart, with the price each item had when it was added, into the
 * account and answers with the merged list (POST /api/v1/cart/import). The backend keeps the
 * first price it knows.
 */
export async function POST(request: Request) {
  const body = await readBody(request, importSchema);
  if (body instanceof Response) return body;
  if (!USING_MOCK) return forwardJson(request, "/cart/import", { body });
  const user = await mockUser();
  if (user instanceof Response) return user;
  const known = new Set((await api.getProductsByIds(body.productIds)).map((p) => p.id));
  importCart(user, body.productIds, body.prices ?? [], known);
  const ids = cartIds(user);
  return Response.json(cartRows(user, ids.length ? await api.getProductsByIds(ids) : []));
}
