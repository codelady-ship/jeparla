import { apiFetch } from "@/lib/api/http";
import { visitorHeaders } from "@/lib/api/live";
import { USING_MOCK } from "@/lib/api/mode";
import { problemResponse } from "@/lib/api/problem";
import { readJson, requestLocale } from "@/lib/auth/server";
import { sampleRequestSchema } from "@/lib/samples/request";

/** "This is my store" and "remove this page" of a sample page (#646); no sign-in, limited per visitor. */
export async function POST(request: Request, ctx: RouteContext<"/api/samples/[slug]/requests">) {
  const parsed = sampleRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) return Response.json({ errors: { form: "phoneInvalid" } }, { status: 400 });
  if (USING_MOCK) return new Response(null, { status: 204 });
  try {
    await apiFetch(`/sample-stores/${encodeURIComponent((await ctx.params).slug)}/requests`, {
      method: "POST",
      body: parsed.data,
      locale: requestLocale(request),
      headers: await visitorHeaders(),
    });
    return new Response(null, { status: 204 });
  } catch (e) {
    return problemResponse(e);
  }
}
