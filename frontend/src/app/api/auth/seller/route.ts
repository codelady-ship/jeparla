import { apiFetch } from "@/lib/api/http";
import { problemResponse } from "@/lib/api/problem";
import { authCall, sessionOf, startSession } from "@/lib/auth/backend";
import { DEMO_AUTH, readJson, requestLocale, writeSession } from "@/lib/auth/server";
import { applyWithStore, DEMO_APPLY_RESULT } from "@/lib/seller/apply";
import { normalizePhone, sellerSignup } from "@/lib/seller/schemas";

/**
 * Seller sign-up from the /sell wizard:
 * 1. POST /auth/register/merchant (the phone is the login),
 * 2. the store application (lib/seller/apply).
 * 201 as soon as the account exists; `storeSaved` says whether the store was kept too (#533), and
 * if not it is sent again to /api/merchant/store. Documents and products come after the sign-up
 * (#562). With the sample data nothing is stored.
 */
export async function POST(request: Request) {
  const parsed = sellerSignup.safeParse(await readJson(request));
  if (!parsed.success) return Response.json({ errors: { form: "server" } }, { status: 400 });
  const { account, ...application } = parsed.data;
  const phone = normalizePhone(account.phone) ?? account.phone;
  if (DEMO_AUTH) {
    // No e-mail in this flow; the phone identifies the seller.
    const session = { name: account.name, email: phone, role: "MERCHANT" as const };
    await writeSession(session);
    return Response.json({ session, ...DEMO_APPLY_RESULT }, { status: 201 });
  }

  const locale = requestLocale(request);
  let session;
  let token: string;
  try {
    const { auth, refreshToken } = await authCall(
      "/register/merchant",
      { name: account.name, phone, password: account.password },
      { locale },
    );
    await startSession(auth, refreshToken);
    session = sessionOf(auth.user);
    token = auth.accessToken;
  } catch (e) {
    return problemResponse(e);
  }

  const result = await applyWithStore(
    (path, options) => apiFetch(path, { token, locale, timeoutMs: 15_000, ...options }),
    application,
  );
  return Response.json({ session, ...result }, { status: 201 });
}
