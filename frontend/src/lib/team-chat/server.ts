import { cookies } from "next/headers";
import { apiFetch, ApiError, type RequestOptions } from "@/lib/api/http";
import { visitorHeaders } from "@/lib/api/live";
import { USING_MOCK } from "@/lib/api/mode";
import { problemResponse } from "@/lib/api/problem";
import { ACCESS_COOKIE, REFRESH_COOKIE, userFetch } from "@/lib/auth/backend";
import { requestLocale } from "@/lib/auth/server";
import type { TeamChat } from "@/types/team-chat";

/** A guest's key to the own conversation. JavaScript never sees it; sent only to these routes. */
const GUEST_COOKIE = "jeparla_team_chat";
const YEAR = 365 * 86_400;

/** The sample data keeps nothing: every visit is a guest's first one. */
export const EMPTY_CHAT: TeamChat = {
  writer: "GUEST",
  name: null,
  status: null,
  messages: [],
  hasOlder: false,
  unread: 0,
};

/**
 * A call about the own conversation: as the signed-in user, or as the guest whose key is in the cookie.
 * Which conversation it is, the backend decides from these alone.
 */
export async function teamCall<T>(
  request: Request,
  path: string,
  options: Pick<RequestOptions, "method" | "body" | "query"> = {},
): Promise<T> {
  const jar = await cookies();
  const locale = requestLocale(request);
  const key = jar.get(GUEST_COOKIE)?.value;
  // For a signed-in writer the backend only says whether this browser also has a guest's conversation.
  const headers = { ...(await visitorHeaders()), ...(key && { "X-Team-Chat-Key": key }) };
  if (jar.has(ACCESS_COOKIE) || jar.has(REFRESH_COOKIE)) {
    try {
      return await userFetch<T>(`/team-chat${path}`, {
        ...options,
        locale,
        headers,
        canRefresh: true,
      });
    } catch (e) {
      // A session that ended is a guest again.
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    }
  }
  return apiFetch<T>(`/team-chat${path}`, { ...options, locale, headers });
}

export async function keepGuestKey(key: string) {
  (await cookies()).set(GUEST_COOKIE, key, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/team-chat",
    maxAge: YEAR,
  });
}

/** The answer of {@link teamCall} as a response of this site; `mock` stands in for it on the sample data. */
export async function answer<T>(call: () => Promise<T>, mock: T | null): Promise<Response> {
  if (USING_MOCK)
    return mock === null
      ? Response.json({ errors: { form: "unavailable" } }, { status: 503 })
      : Response.json(mock);
  try {
    const data = await call();
    return data === null
      ? new Response(null, { status: 204 })
      : Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return problemResponse(e);
  }
}

/** A message number from the query, or null. */
export function seqParam(request: Request, name: string): number | null {
  const n = Number(new URL(request.url).searchParams.get(name));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export const badRequest = () => Response.json({ errors: { form: "invalid" } }, { status: 400 });
