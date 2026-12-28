import { problemResponse } from "@/lib/api/problem";
import { authCall, sessionOf, startSession } from "@/lib/auth/backend";
import { fieldErrors } from "@/lib/auth/schemas";
import { DEMO_AUTH, readJson, requestLocale, writeSession } from "@/lib/auth/server";
import { accountStep, normalizePhone } from "@/lib/seller/schemas";

/**
 * The account of the sign-up chat (#611): the same registration as /api/auth/seller without the store, so a chat that
 * stops after it goes on from the cabinet. The store follows on /api/merchant/store.
 */
export async function POST(request: Request) {
  const parsed = accountStep.safeParse(await readJson(request));
  if (!parsed.success) return Response.json({ errors: fieldErrors(parsed.error) }, { status: 400 });
  const { name, password } = parsed.data;
  const phone = normalizePhone(parsed.data.phone) ?? parsed.data.phone;
  if (DEMO_AUTH) {
    const session = { name, email: phone, role: "MERCHANT" as const };
    await writeSession(session);
    return Response.json({ session }, { status: 201 });
  }
  try {
    const { auth, refreshToken } = await authCall(
      "/register/merchant",
      { name, phone, password },
      { locale: requestLocale(request) },
    );
    await startSession(auth, refreshToken);
    return Response.json({ session: sessionOf(auth.user) }, { status: 201 });
  } catch (e) {
    return problemResponse(e);
  }
}
