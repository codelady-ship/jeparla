import type { Session } from "@/lib/auth/session";
import { API_BASE } from "./http";
import { demoSellerOwns } from "./mock/merchant-demo";

/** Cabinet pages of one product: /merchant/products/<id>, .../edit and .../ai-studio. */
export const MERCHANT_PRODUCT_PAGE =
  /^\/merchant\/products\/(?!new\/?$)([^/]+)(?:\/(?:edit|ai-studio))?\/?$/;

/**
 * Is product `id` one of the signed-in seller's own (#319)? Asked by the proxy before a
 * cabinet product page renders: the page streams (Cache Components), so its own notFound()
 * can only show the 404 view with a 200 status. Someone else's product (403) and a missing
 * one (404) are "no". When the backend cannot answer, or the token is missing or expired,
 * the page is let through and shows its own state: this check never turns an outage into a 404.
 */
export async function merchantProductExists(
  rawId: string,
  { mock, session, accessToken }: { mock: boolean; session: Session; accessToken?: string },
): Promise<boolean> {
  if (!/^\d{1,15}$/.test(rawId)) return false;
  const id = Number(rawId);
  if (mock) return demoSellerOwns(session, id);
  if (!accessToken) return true;
  try {
    const res = await fetch(`${API_BASE}/api/v1/merchant/products/${id}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(3_000),
    });
    return res.status !== 404 && res.status !== 403;
  } catch {
    return true;
  }
}
