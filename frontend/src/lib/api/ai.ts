import { userFetch } from "@/lib/auth/backend";
import type { Session } from "@/lib/auth/session";
import type { AiJob, AiModel, AiStatus, ModelAudience } from "@/types/ai";
import { modelFits, suggestAudience } from "@/lib/merchant/audience";
import { SAMPLE_AI_MODELS } from "./mock/ai";
import { CATEGORIES, PRODUCTS } from "./mock/fixtures";
import { USING_MOCK } from "./mode";

/**
 * AI Studio reads (#55, #130): GET /api/v1/merchant/ai/status, /jobs?productId=
 * and /models?productId= (only models that fit the product's audience, #121: a
 * kids piece only on a child model). The backend checks the role and the
 * product's owner on every call.
 *
 * No AI provider ships with the site (owner decision): until the owner sets one in
 * the backend env, the real API answers `configured: false` and the studio says so.
 * With the sample data there is no backend, and this answers what the API answers
 * without a provider: "not configured", no jobs, and the starter library of three
 * AI-made models (#315) to look at. It never shows sample or invented results.
 */
export interface AiStudioApi {
  status(): Promise<AiStatus>;
  jobs(productId: number): Promise<AiJob[]>;
  models(filter?: { productId?: number; audience?: ModelAudience }): Promise<AiModel[]>;
  /** The store's own AI models (#496), any number (#582): the photos of its products are made on them. */
  storeModels(): Promise<AiModel[]>;
}

export const NOT_CONFIGURED: AiStatus = {
  configured: false,
  provider: "none",
  dailyLimit: 10,
  usedToday: 0,
  maxAttempts: 3,
  studioLook: false,
};

const sampleAiStudioApi: AiStudioApi = {
  status: async () => NOT_CONFIGURED,
  jobs: async () => [],
  storeModels: async () => [],
  models: async ({ productId, audience } = {}) => {
    const product = PRODUCTS.find((p) => p.id === productId);
    const worn = suggestAudience(product?.categoryId, CATEGORIES);
    return SAMPLE_AI_MODELS.filter(
      (m) => (!audience || m.audience === audience) && (!product || modelFits(worn, m.audience)),
    );
  },
};

const httpAiStudioApi: AiStudioApi = {
  status: () => userFetch<AiStatus>("/merchant/ai/status"),
  jobs: (productId) => userFetch<AiJob[]>("/merchant/ai/jobs", { query: { productId } }),
  models: (filter = {}) => userFetch<AiModel[]>("/merchant/ai/models", { query: filter }),
  storeModels: () => userFetch<AiModel[]>("/merchant/ai/store-models"),
};

export function aiStudioApi(session: Session): AiStudioApi {
  void session;
  return USING_MOCK ? sampleAiStudioApi : httpAiStudioApi;
}

/**
 * Admin reads of the model library (#130): GET /api/v1/admin/ai-models, every
 * model with the inactive ones. The sample data has the three AI-made women of the home
 * page hero (#318), so the library can be tried without a backend.
 */
export interface AdminAiModelsApi {
  list(): Promise<AiModel[]>;
}

export function adminAiModelsApi(session: Session): AdminAiModelsApi {
  void session;
  return USING_MOCK
    ? { list: async () => SAMPLE_AI_MODELS }
    : { list: () => userFetch<AiModel[]>("/admin/ai-models") };
}
