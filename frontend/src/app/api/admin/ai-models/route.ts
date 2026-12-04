import { USING_MOCK } from "@/lib/api";
import { forwardJson } from "@/lib/api/forward";
import { sampleAiModels } from "@/lib/api/mock/ai";
import { aiModelSchema } from "@/lib/admin/ai-models";
import { readAdmin } from "@/lib/admin/server";

/**
 * POST /api/v1/admin/ai-models (#130): add an AI model (not a real person) to the library.
 * It starts active and without photos; the backend checks the ADMIN role and audits it.
 * With the sample data (#318): checks the role and the form, answers as the API; nothing is stored.
 */
export async function POST(request: Request) {
  const read = await readAdmin(request, aiModelSchema, { live: true });
  if (read instanceof Response) return read;
  if (USING_MOCK) return Response.json(sampleAiModels.created(read.data), { status: 201 });
  return forwardJson(request, "/admin/ai-models", { body: read.data, status: 201 });
}
