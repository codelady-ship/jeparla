/**
 * AI Studio (#55): GET /api/v1/merchant/ai/status and /jobs. Mirrors
 * backend az.jeparla.ai.dto. No provider ships with the site: until the owner
 * connects one, `configured` is false and job requests answer 503.
 */
/** STUDIO_LOOK (#119): the seller's photo cleaned up (background, crop, shadow), not generated. */
export type AiJobKind = "AI_PHOTOSHOOT" | "VIRTUAL_TRY_ON" | "STUDIO_LOOK";

export type AiJobStatus =
  "QUEUED" | "PROCESSING" | "REVIEW_REQUIRED" | "APPROVED" | "FAILED" | "CANCELLED";

export type AiStatus = {
  configured: boolean;
  provider: string;
  dailyLimit: number;
  usedToday: number;
  maxAttempts: number;
  /** STUDIO_LOOK has its own non-generative processor (#119), on or off separately. */
  studioLook: boolean;
  /** The first photo of a new product queues an on-model image by itself (#121, #316). */
  autoTryOn?: boolean;
};

export type AiAsset = {
  id: number;
  /** Short-lived private URL while the job waits for review, else null. */
  previewUrl: string | null;
  width: number;
  height: number;
  productImageId: number | null;
  /** False for a STUDIO_LOOK clean-up: published without the AI label (#119). */
  aiGenerated: boolean;
};

export type AiJob = {
  id: number;
  productId: number;
  sourceImageId: number | null;
  kind: AiJobKind;
  /** AI model of the library for VIRTUAL_TRY_ON (#130), else null. */
  modelId?: number | null;
  status: AiJobStatus;
  attempts: number;
  maxAttempts: number;
  errorCode: string | null;
  canRetry: boolean;
  createdAt: string;
  updatedAt: string;
  assets: AiAsset[];
};

export const AI_JOB_KINDS = [
  "VIRTUAL_TRY_ON",
  "AI_PHOTOSHOOT",
  "STUDIO_LOOK",
] as const satisfies readonly AiJobKind[];

/** Whether a kind can take jobs: STUDIO_LOOK runs on its own processor. */
export const kindAvailable = (status: AiStatus, kind: AiJobKind) =>
  kind === "STUDIO_LOOK" ? status.studioLook : status.configured;

/** Error codes the API may return or store on a job; each has a message in Merchant.ai.errors. */
export const AI_ERROR_CODES = [
  "ai.not_configured",
  "ai.cost_limit",
  "ai.provider_error",
  "ai.provider_refused",
  "ai.timeout",
  "ai.bad_result",
  "ai.source_gone",
  "ai.job_state",
  "ai.no_attempts_left",
  "ai.source_image",
  "ai.source_ai_generated",
  "ai.source_not_stored",
  "ai.quota",
  "ai.model_inactive",
  "ai.model_kind",
  "ai.model_mismatch",
  "ai.store_models",
] as const;

export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

/** AI model library (#130): admin-managed AI models (not real people). */
export type ModelAudience = "WOMEN" | "MEN" | "KIDS";
export type SkinTone = "LIGHT" | "MEDIUM_LIGHT" | "MEDIUM" | "MEDIUM_DARK" | "DARK";
export type ModelStyle = "CLASSIC" | "CASUAL" | "EVENING" | "MINIMAL";
export type ModelPose = "HAND" | "EAR" | "NECK" | "WRIST" | "HALF_PORTRAIT";

export type AiModelImage = {
  id: number;
  url: string;
  pose: ModelPose;
  width: number;
  height: number;
};

/** A model as a seller picks it (#582); GET /api/v1/ai-models answers exactly this, publicly. */
export type ModelChoice = { id: number; name: string; imageUrl: string | null };

export const modelChoice = (m: AiModel): ModelChoice => ({
  id: m.id,
  name: m.name,
  imageUrl: m.images[0]?.url ?? null,
});

export type AiModel = {
  id: number;
  name: string;
  audience: ModelAudience;
  skinTone: SkinTone;
  style: ModelStyle;
  origin: string;
  active: boolean;
  isDefault: boolean;
  sortOrder: number;
  poses: ModelPose[];
  images: AiModelImage[];
};
