import { type NextFetchEvent, type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { USING_MOCK } from "./lib/api/mode";
import { detailExists, type DetailKind } from "./lib/api/exists";
import { MERCHANT_PRODUCT_PAGE, merchantProductExists } from "./lib/api/merchant-exists";
import { API_BASE } from "./lib/api/http";
import {
  decodeSession,
  PROTECTED,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  SIGNED_IN_COOKIE,
} from "./lib/auth/session";
import {
  ACCESS_COOKIE,
  BACKEND_REFRESH_COOKIE,
  needsRefresh,
  REFRESH_COOKIE,
  refreshTokenFrom,
  relayHeaders,
} from "./lib/auth/tokens";
import { routing } from "./i18n/routing";
import { aiSource, aiVisitUrl, landingPage } from "./lib/ai-referrer";
import {
  DEMO_SHARE_CODE,
  DEMO_SHARE_SLUG,
  LOCALE_COOKIE,
  SHARE_PATH,
  shareLocale,
  shareTarget,
} from "./lib/share-link";

const intl = createMiddleware(routing);
const LOCALE_PREFIX = new RegExp(`^/(${routing.locales.join("|")})(?=/|$)`);
const DETAIL = /^\/(products|stores|categories|collections)\/([^/]+)\/?$/;

function decodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Locale routing, plus a UX-only gate for /merchant and /admin: guests go to the
 * login page, wrong roles go home. Real access control is in the backend.
 */
export default async function proxy(request: NextRequest, event?: NextFetchEvent) {
  const { pathname, search } = request.nextUrl;
  const share = pathname.match(SHARE_PATH);
  if (share) return shareRedirect(request, share[1].toLowerCase());
  const locale = pathname.match(LOCALE_PREFIX)?.[1];
  const rest = locale ? pathname.slice(locale.length + 1) || "/" : pathname;

  // Detail pages stream, so their own notFound() could only send a 200 with noindex.
  // Only full document loads: client navigations and prefetches (RSC requests) have no
  // status to fix and would ask the backend for every card on a page.
  const isDocument = !request.headers.has("rsc") && !request.headers.has("next-router-prefetch");
  const detail = locale && isDocument ? rest.match(DETAIL) : null;
  const visitor = relayHeaders((name) => request.headers.get(name));
  if (
    detail &&
    !(await detailExists(detail[1] as DetailKind, decodeSlug(detail[2]), USING_MOCK, visitor))
  ) {
    // The site 404 page in this language (app/[locale]/404), with a real 404 status.
    return NextResponse.rewrite(new URL(`/${locale}/404`, request.url), { status: 404 });
  }
  if (locale && isDocument) countAiVisit(request, rest, event);
  const area = PROTECTED.find((p) => rest === p.prefix || rest.startsWith(`${p.prefix}/`));

  if (area) {
    const session = decodeSession(request.cookies.get(SESSION_COOKIE)?.value);
    // Without a language in the address: the chosen one, else the device's (as for public pages).
    const base = `/${locale ?? requestedLocale(request)}`;
    if (!session) {
      // A link read ahead while the session ended: the login page has no such part and would answer 404
      // in the console. Nothing to read ahead; a real click then loads the page and is sent to the login.
      // Next hides its own prefetch headers from this file, so the browser's header tells them apart.
      if (request.headers.get("sec-fetch-dest") === "empty")
        // Not a 204: Next wraps the answer in a new Response, which takes no body-less status.
        return new NextResponse("", {
          headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
        });
      const url = new URL(`${base}/login`, request.url);
      url.searchParams.set("next", rest + search);
      return NextResponse.redirect(url);
    }
    if (!area.roles.includes(session.role)) {
      return NextResponse.redirect(new URL(base, request.url));
    }
    // Cabinet pages call the API with the access token while they render, and a server
    // component cannot store a new one: refresh it here, then load the page again.
    if (!USING_MOCK && needsRefresh(request.cookies.get(ACCESS_COOKIE)?.value)) {
      const refreshed = await refreshTokens(request);
      if (refreshed === "expired") {
        const url = new URL(`${base}/login`, request.url);
        url.searchParams.set("next", rest + search);
        return clearAuth(NextResponse.redirect(url));
      }
      if (refreshed) {
        const again = NextResponse.redirect(request.url, 303);
        writeTokens(again, refreshed);
        return again;
      }
    }
    // A cabinet product page streams too: an unknown or someone else's product gets a real
    // 404 here, not the 404 view with a 200 (#319).
    const product = locale && isDocument ? rest.match(MERCHANT_PRODUCT_PAGE) : null;
    if (
      product &&
      !(await merchantProductExists(product[1], {
        mock: USING_MOCK,
        session,
        accessToken: request.cookies.get(ACCESS_COOKIE)?.value,
      }))
    ) {
      return NextResponse.rewrite(new URL(`/${locale}/404`, request.url), { status: 404 });
    }
  }
  return intl(request);
}

const requestedLocale = (request: NextRequest) =>
  shareLocale(request.cookies.get(LOCALE_COOKIE)?.value, request.headers.get("accept-language"));

/** Store slug behind a share code; null for an unknown or replaced code, "error" when unreachable. */
async function resolveShareCode(code: string): Promise<string | null | "error"> {
  if (USING_MOCK) return code === DEMO_SHARE_CODE ? DEMO_SHARE_SLUG : null;
  try {
    const res = await fetch(`${API_BASE}/api/v1/share/${encodeURIComponent(code)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) return "error";
    return ((await res.json()) as { slug: string }).slug;
  } catch {
    return "error";
  }
}

/**
 * /s/<code> (#100): a temporary redirect to the store page (the code can be replaced, so
 * nothing may cache it for long), the 404 page for an unknown code, the store list when the
 * backend cannot answer.
 */
async function shareRedirect(request: NextRequest, code: string) {
  const locale = requestedLocale(request);
  const slug = await resolveShareCode(code);
  if (slug === null)
    return NextResponse.rewrite(new URL(`/${locale}/404`, request.url), { status: 404 });
  const target =
    slug === "error"
      ? `/${locale}/stores`
      : shareTarget(slug, locale, request.nextUrl.searchParams);
  const response = NextResponse.redirect(new URL(target, request.url), 307);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

type Tokens = { access: string; expiresIn: number; refresh: string | null };

/** New tokens, "expired" when the backend refused the refresh token, null when unreachable. */
async function refreshTokens(request: NextRequest): Promise<Tokens | "expired" | null> {
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refresh) return "expired";
  try {
    const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Cookie: `${BACKEND_REFRESH_COOKIE}=${refresh}`,
        ...relayHeaders((name) => request.headers.get(name)),
      },
      signal: AbortSignal.timeout(5_000),
    });
    if (res.status === 401) return "expired";
    if (!res.ok) return null;
    const body = (await res.json()) as { accessToken: string; expiresIn: number };
    return {
      access: body.accessToken,
      expiresIn: body.expiresIn,
      refresh: refreshTokenFrom(res.headers),
    };
  } catch {
    return null;
  }
}

const tokenCookie = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: process.env.NODE_ENV === "production",
} as const;

function writeTokens(response: NextResponse, tokens: Tokens) {
  response.cookies.set(ACCESS_COOKIE, tokens.access, { ...tokenCookie, maxAge: tokens.expiresIn });
  if (tokens.refresh)
    response.cookies.set(REFRESH_COOKIE, tokens.refresh, {
      ...tokenCookie,
      maxAge: SESSION_MAX_AGE,
    });
}

function clearAuth(response: NextResponse) {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, SESSION_COOKIE, SIGNED_IN_COOKIE])
    response.cookies.delete(name);
  return response;
}

export const config = {
  // Everything except API routes, Next internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};

/**
 * A page load that came from an AI assistant's answer (#62): reported to the backend's
 * counter from the server, with the visitor's user agent and address (relayHeaders), so it
 * can leave out bots and reloads. Never awaited by the page and never fails it.
 */
function countAiVisit(request: NextRequest, rest: string, event?: NextFetchEvent) {
  if (USING_MOCK || request.method !== "GET") return;
  const purpose = request.headers.get("sec-purpose") ?? request.headers.get("purpose");
  if (purpose?.toLowerCase().includes("prefetch")) return;
  const source = aiSource(request.headers.get("referer"), request.nextUrl.searchParams);
  if (!source) return;
  const sent = fetch(aiVisitUrl(API_BASE, source, landingPage(rest)), {
    method: "POST",
    headers: {
      "User-Agent": request.headers.get("user-agent") ?? "",
      ...relayHeaders((name) => request.headers.get(name)),
    },
    signal: AbortSignal.timeout(3_000),
  }).then(
    () => undefined,
    () => undefined,
  );
  event?.waitUntil(sent);
}
