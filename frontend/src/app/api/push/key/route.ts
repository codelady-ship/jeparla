import { USING_MOCK } from "@/lib/api";
import { forwardGet } from "@/lib/api/forward";

/** Whether browser push is on and its VAPID public key (#365, /api/v1/push/key). */
export async function GET(request: Request) {
  // The sample data has no backend and no keys: the account page hides the switch.
  if (USING_MOCK) return Response.json({ enabled: false, publicKey: null });
  return forwardGet(request, "/push/key");
}
