import { cookies } from "next/headers";
import { API_BASE } from "@/lib/api/http";
import { endSession, REFRESH_COOKIE } from "@/lib/auth/backend";

/** This browser's push endpoint, if the page sent one (#374). Anything else is ignored. */
async function pushEndpointOf(request: Request): Promise<string | null> {
  const body = (await request.json().catch(() => null)) as { pushEndpoint?: unknown } | null;
  const endpoint = body?.pushEndpoint;
  return typeof endpoint === "string" && endpoint.startsWith("https://") && endpoint.length <= 1024
    ? endpoint
    : null;
}

/**
 * Ends the session here and revokes the refresh token family in the backend. With this
 * browser's push endpoint, the backend also removes the account's subscription of it.
 */
export async function POST(request: Request) {
  const refresh = (await cookies()).get(REFRESH_COOKIE)?.value;
  if (refresh) {
    const pushEndpoint = await pushEndpointOf(request);
    await fetch(`${API_BASE}/api/v1/auth/logout`, {
      method: "POST",
      headers: {
        Cookie: `jeparla_refresh=${refresh}`,
        ...(pushEndpoint && { "Content-Type": "application/json" }),
      },
      ...(pushEndpoint && { body: JSON.stringify({ pushEndpoint }) }),
      signal: AbortSignal.timeout(5_000),
    }).catch(() => undefined);
  }
  await endSession();
  return new Response(null, { status: 204 });
}
