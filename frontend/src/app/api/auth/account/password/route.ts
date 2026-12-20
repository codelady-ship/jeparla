import { USING_MOCK } from "@/lib/api";
import { problemResponse } from "@/lib/api/problem";
import { endSession, userFetch } from "@/lib/auth/backend";
import { changePasswordSchema, fieldErrors } from "@/lib/auth/schemas";
import { readJson, readSession, requestLocale } from "@/lib/auth/server";

/**
 * POST: the signed-in user changes their password (#491, POST /api/v1/auth/me/password). The
 * backend ends every session, so this one's cookies go too. No accounts in the sample data: 503.
 */
export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return Response.json({ errors: { form: "sessionExpired" } }, { status: 401 });
  const parsed = changePasswordSchema.safeParse(await readJson(request));
  if (!parsed.success) return Response.json({ errors: fieldErrors(parsed.error) }, { status: 400 });
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  const { currentPassword, newPassword } = parsed.data;
  try {
    await userFetch("/auth/me/password", {
      method: "POST",
      body: { currentPassword, newPassword },
      canRefresh: true,
      locale: requestLocale(request),
    });
  } catch (e) {
    return problemResponse(e);
  }
  await endSession();
  return new Response(null, { status: 204 });
}
