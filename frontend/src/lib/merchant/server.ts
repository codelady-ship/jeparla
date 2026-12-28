import { redirect } from "next/navigation";
import { merchantApi, type MerchantApi } from "@/lib/api/merchant";
import { readSession } from "@/lib/auth/server";
import type { Session } from "@/lib/auth/session";
import { ApiError } from "@/lib/api/http";

const MERCHANT_ROLES = new Set(["MERCHANT", "ADMIN"]);

/**
 * True only when the backend says this seller has not applied with a store yet (#533). Any other
 * failure is false: the page's own call then reports it.
 */
export async function hasNoStore({
  session,
  api,
}: {
  session: Session;
  api: MerchantApi;
}): Promise<boolean> {
  if (session.role !== "MERCHANT") return false;
  try {
    await api.store();
    return false;
  } catch (e) {
    return e instanceof ApiError && e.code === "merchant.no_store";
  }
}

/**
 * Cabinet pages: the proxy already sent guests to /login, this is the second
 * check (the backend is the real one). Returns the session and its API. A seller without a store
 * goes to /merchant, which shows the application form; pages that work without a store say so.
 */
export async function merchantContext({
  storeRequired = true,
}: { storeRequired?: boolean } = {}): Promise<{ session: Session; api: MerchantApi }> {
  const session = await readSession();
  if (!session) redirect("/login?next=/merchant");
  if (!MERCHANT_ROLES.has(session.role)) redirect("/");
  const context = { session, api: merchantApi(session) };
  if (storeRequired && (await hasNoStore(context))) redirect("/merchant");
  return context;
}

/** Route handlers: the session, or the error response to return. */
export async function merchantOr401(): Promise<Session | Response> {
  const session = await readSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!MERCHANT_ROLES.has(session.role))
    return Response.json({ error: "forbidden" }, { status: 403 });
  return session;
}
