import { forwardJson } from "@/lib/api/forward";
import { USING_MOCK } from "@/lib/api/mode";
import { merchantOr401 } from "@/lib/merchant/server";

/**
 * The seller asks for the PREMIUM plan (#397): POST /merchant/store/plan-request. The team gets
 * in touch; nothing changes or is charged. Demo: answers, nothing is stored.
 */
export async function POST(request: Request) {
  if (!USING_MOCK) return forwardJson(request, "/merchant/store/plan-request", { body: null });
  const session = await merchantOr401();
  if (session instanceof Response) return session;
  return Response.json({ planRequestedAt: new Date().toISOString() });
}
