import { API_BASE } from "@/lib/api/http";
import { visitorHeaders } from "@/lib/api/live";
import { USING_MOCK } from "@/lib/api/mode";
import { relayAnswer } from "@/lib/auth/recovery-server";

/**
 * One-click unsubscribe from price and store e-mails (#365). Two callers: the
 * /[locale]/unsubscribe page after the buyer opened the e-mail link, and mail apps that
 * POST `List-Unsubscribe=One-Click` to the List-Unsubscribe header URL (RFC 8058), from
 * no page at all. Neither is signed in: the signed token in the query names the account.
 */
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!/^\d{1,19}\.[A-Za-z0-9_-]{43}$/.test(token))
    return relayAnswer(400, "unsubscribe.token", null);
  if (USING_MOCK) return relayAnswer(204, null, null);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/email/unsubscribe?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { Accept: "application/json", ...(await visitorHeaders()) },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return relayAnswer(503, null, null);
  }
  let code: string | null = null;
  if (!res.ok) {
    const p = (await res.json().catch(() => ({}))) as { code?: unknown };
    code = typeof p.code === "string" ? p.code : null;
  }
  return relayAnswer(res.status, code, null);
}
