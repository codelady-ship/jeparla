import { USING_MOCK } from "@/lib/api";
import { forwardGet, forwardJson } from "@/lib/api/forward";
import { alertSettings, setAlertSettings } from "@/lib/api/mock/shopping";
import { mockUser, readBody, settingsSchema } from "@/lib/api/shopping-routes";

/** Whether price notifications also go by e-mail (#359, /api/v1/price-alerts/settings). */
export async function GET(request: Request) {
  if (!USING_MOCK) return forwardGet(request, "/price-alerts/settings");
  const user = await mockUser();
  if (user instanceof Response) return user;
  return Response.json(alertSettings(user));
}

export async function PUT(request: Request) {
  const body = await readBody(request, settingsSchema);
  if (body instanceof Response) return body;
  if (!USING_MOCK) return forwardJson(request, "/price-alerts/settings", { method: "PUT", body });
  const user = await mockUser();
  if (user instanceof Response) return user;
  setAlertSettings(user, body);
  return Response.json(body);
}
