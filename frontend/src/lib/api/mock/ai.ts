import type { AiModelInput } from "@/lib/admin/ai-models";
import type { AiJob, AiModel, AiStatus, ModelPose } from "@/types/ai";

/**
 * Sample data of AI Studio and the AI model library (#318), so the admin library, the "AI
 * result awaits approval" states and the buyer's "AI ilə yaradılıb" label can be seen and
 * tested without a backend.
 *
 * The three women are the AI-made models of the home page hero (Vheer, "Text to Image",
 * 2026-11-08, docs/credits.md): not real people, and every photo of them is labelled AI. No
 * AI provider is called; nothing here is a real seller's result.
 */

const MODEL_ORIGIN = "Vheer, Text to Image, 2026-11-08";

const sampleModel = (
  id: number,
  name: string,
  skinTone: AiModel["skinTone"],
  style: AiModel["style"],
): AiModel => ({
  id,
  name,
  audience: "WOMEN",
  skinTone,
  style,
  origin: MODEL_ORIGIN,
  active: true,
  isDefault: id === 1,
  sortOrder: id * 10,
  poses: ["HALF_PORTRAIT"],
  images: [
    {
      id: id * 100,
      url: `/demo/models/model-${id - 1}.webp`,
      pose: "HALF_PORTRAIT",
      width: 600,
      height: 750,
    },
  ],
});

export const SAMPLE_AI_MODELS: AiModel[] = [
  sampleModel(1, "Aylin", "LIGHT", "CLASSIC"),
  sampleModel(2, "Nərmin", "MEDIUM", "EVENING"),
  sampleModel(3, "Səbinə", "DARK", "MINIMAL"),
];

/**
 * What the admin library routes answer with the sample data. Nothing is stored: like the
 * other admin demos (categories, collections), the answer is what the API would return and
 * the page keeps it until reload.
 */
export const sampleAiModels = {
  created(input: AiModelInput): AiModel {
    const id = Math.max(0, ...SAMPLE_AI_MODELS.map((m) => m.id)) + 1;
    return { id, ...input, isDefault: false, poses: [], images: [] };
  },
  updated(id: number, input: AiModelInput): AiModel {
    const base = SAMPLE_AI_MODELS.find((m) => m.id === id);
    return base
      ? { ...base, ...input, isDefault: base.isDefault && input.active }
      : { id, ...input, isDefault: false, poses: [], images: [] };
  },
  /** Null for an unknown or inactive model, as the API's 404 and 409. */
  madeDefault(id: number): AiModel | null {
    const base = SAMPLE_AI_MODELS.find((m) => m.id === id);
    return base?.active ? { ...base, isDefault: true } : null;
  },
  /**
   * The sample data has no storage to keep the uploaded file: the new pose is shown with the
   * model's own sample photo, so the flow (pose, list, remove) can still be checked.
   */
  attached(id: number, pose: ModelPose): AiModel | null {
    const base = SAMPLE_AI_MODELS.find((m) => m.id === id);
    if (!base) return null;
    const photo = base.images[0];
    const images = [
      ...base.images.filter((img) => img.pose !== pose),
      { ...photo, id: id * 100 + base.images.length + 1, pose },
    ];
    return { ...base, images, poses: [...new Set(images.map((img) => img.pose))] };
  },
  removed(id: number, imageId: number): AiModel | null {
    const base = SAMPLE_AI_MODELS.find((m) => m.id === id);
    if (!base) return null;
    const images = base.images.filter((img) => img.id !== imageId);
    return { ...base, images, poses: [...new Set(images.map((img) => img.pose))] };
  },
};

/** AI Studio with a provider connected (#318): for tests and stories, not the default demo. */
export const CONNECTED_AI_STATUS: AiStatus = {
  configured: true,
  provider: "sample",
  dailyLimit: 10,
  usedToday: 1,
  maxAttempts: 3,
  studioLook: false,
  autoTryOn: true,
};

/** An on-model result that waits for the seller's approval (#316, #318). */
export const REVIEW_REQUIRED_JOB: AiJob = {
  id: 9001,
  productId: 1,
  sourceImageId: 1,
  kind: "VIRTUAL_TRY_ON",
  modelId: 1,
  status: "REVIEW_REQUIRED",
  attempts: 1,
  maxAttempts: 3,
  errorCode: null,
  canRetry: false,
  createdAt: "2026-11-23T10:00:00+04:00",
  updatedAt: "2026-11-23T10:01:00+04:00",
  assets: [
    {
      id: 9101,
      previewUrl: "/demo/models/model-0.webp",
      width: 600,
      height: 750,
      productImageId: null,
      aiGenerated: true,
    },
  ],
};
