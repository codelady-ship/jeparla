import { z } from "zod";
import { apiFetch } from "@/lib/api/http";
import { visitorHeaders } from "@/lib/api/live";
import { USING_MOCK } from "@/lib/api/mode";
import { problemResponse } from "@/lib/api/problem";
import { readJson, requestLocale } from "@/lib/auth/server";
import type { SampleInvite } from "@/types/sample";

const schema = z.object({ token: z.string().min(1).max(128) });

/**
 * The page a take-over link belongs to (#646). The token comes in the body, never in an address, and is not logged.
 */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return Response.json({ errors: { form: "invalid" } }, { status: 400 });
  if (USING_MOCK) return Response.json({ errors: { form: "unavailable" } }, { status: 503 });
  try {
    const invite = await apiFetch<SampleInvite>("/sample-stores/invite", {
      method: "POST",
      body: parsed.data,
      locale: requestLocale(request),
      headers: await visitorHeaders(),
    });
    return Response.json(invite, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return problemResponse(e);
  }
}
