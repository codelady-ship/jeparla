import { z } from "zod";
import { USING_MOCK } from "@/lib/api";
import { SAMPLE_AI_MODELS } from "@/lib/api/mock/ai";
import { readJson } from "@/lib/auth/server";
import { aiForward } from "@/lib/merchant/ai-forward";
import { merchantOr401 } from "@/lib/merchant/server";

const storeModelsRequest = z.object({
  modelIds: z.array(z.number().int().positive()).max(500),
});

/**
 * PUT /api/v1/merchant/ai/store-models (#496): the store's own AI models, any number, in
 * order. The backend checks the store's owner and that each model is offered by the library.
 */
export async function PUT(request: Request) {
  const session = await merchantOr401();
  if (session instanceof Response) return session;
  const parsed = storeModelsRequest.safeParse(await readJson(request));
  if (!parsed.success || new Set(parsed.data.modelIds).size !== parsed.data.modelIds.length)
    return Response.json({ errors: { form: "ai.store_models" } }, { status: 400 });
  if (!USING_MOCK)
    return aiForward(request, "/merchant/ai/store-models", { method: "PUT", body: parsed.data });
  const picked = parsed.data.modelIds.map((id) => SAMPLE_AI_MODELS.find((m) => m.id === id));
  if (picked.some((m) => !m))
    return Response.json({ errors: { form: "ai.model_inactive" } }, { status: 400 });
  return Response.json(picked);
}
