import { api, USING_MOCK } from "@/lib/api";
import { forwardGet } from "@/lib/api/forward";
import { alertIds, alertRows } from "@/lib/api/mock/shopping";
import { mockUser } from "@/lib/api/shopping-routes";

/** The signed-in buyer's price targets (#359, GET /api/v1/price-alerts). */
export async function GET(request: Request) {
  if (!USING_MOCK) return forwardGet(request, "/price-alerts");
  const user = await mockUser();
  if (user instanceof Response) return user;
  const ids = alertIds(user);
  return Response.json(alertRows(user, ids.length ? await api.getProductsByIds(ids) : []));
}
