import { z } from "zod";
import { USING_MOCK } from "@/lib/api";
import { forwardGet, forwardJson } from "@/lib/api/forward";
import { readBody } from "@/lib/api/shopping-routes";

/** This browser's push subscription (#365, /api/v1/push/subscriptions), the signed-in user's own. */
const subscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(1024),
  keys: z.object({ p256dh: z.string().min(1).max(100), auth: z.string().min(1).max(32) }),
});

const unavailable = () => Response.json({ errors: { form: "unavailable" } }, { status: 503 });

function endpointOf(request: Request): string | null {
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  return endpoint && endpoint.length <= 1024 ? endpoint : null;
}

export async function GET(request: Request) {
  const endpoint = endpointOf(request);
  if (!endpoint) return Response.json({ subscribed: false });
  if (USING_MOCK) return Response.json({ subscribed: false });
  return forwardGet(request, "/push/subscriptions", { endpoint });
}

export async function PUT(request: Request) {
  const body = await readBody(request, subscriptionSchema);
  if (body instanceof Response) return body;
  if (USING_MOCK) return unavailable();
  return forwardJson(request, "/push/subscriptions", { method: "PUT", body });
}

export async function DELETE(request: Request) {
  const endpoint = endpointOf(request);
  if (!endpoint) return new Response(null, { status: 204 });
  if (USING_MOCK) return new Response(null, { status: 204 });
  return forwardJson(request, "/push/subscriptions", { method: "DELETE", query: { endpoint } });
}
