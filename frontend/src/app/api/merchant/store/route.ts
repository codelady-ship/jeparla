import { USING_MOCK } from "@/lib/api/mode";
import { userFetch } from "@/lib/auth/backend";
import { readJson, requestLocale } from "@/lib/auth/server";
import { merchantOr401 } from "@/lib/merchant/server";
import { applyWithStore, demoApplyResult } from "@/lib/seller/apply";
import { sellerApplication } from "@/lib/seller/schemas";

/**
 * The store application of a signed-in seller (#533): the rest of a sign-up whose store or first
 * product was not saved, and the form a seller without a store sees in the cabinet. Answers what
 * was kept, like /api/auth/seller; the backend allows one store per account.
 */
export async function POST(request: Request) {
  const session = await merchantOr401();
  if (session instanceof Response)
    return Response.json(
      { errors: { form: session.status === 401 ? "sessionExpired" : "server" } },
      { status: session.status },
    );
  const parsed = sellerApplication.safeParse(await readJson(request));
  if (!parsed.success) return Response.json({ errors: { form: "server" } }, { status: 400 });
  if (USING_MOCK) return Response.json(demoApplyResult(parsed.data));
  const locale = requestLocale(request);
  return Response.json(
    await applyWithStore(
      (path, options) =>
        userFetch(path, { locale, timeoutMs: 15_000, ...options, canRefresh: true }),
      parsed.data,
    ),
  );
}
