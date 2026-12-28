import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { emptyModelInput, upsertModel } from "@/lib/admin/ai-models";
import { adminApi, sampleProduct } from "../admin";
import { CONNECTED_AI_STATUS, REVIEW_REQUIRED_JOB, SAMPLE_AI_MODELS, sampleAiModels } from "./ai";
import { AI_IMAGE_PRODUCT_ID, PRODUCTS } from "./fixtures";

const publicFile = (url: string) => join(process.cwd(), "public", url);

describe("sample AI data (#318)", () => {
  it("has a library of AI-made women with one default and photos that exist", () => {
    expect(SAMPLE_AI_MODELS.length).toBeGreaterThanOrEqual(3);
    expect(SAMPLE_AI_MODELS.filter((m) => m.isDefault)).toHaveLength(1);
    for (const m of SAMPLE_AI_MODELS) {
      expect(m.audience).toBe("WOMEN");
      expect(m.origin).not.toBe("");
      for (const img of m.images) expect(existsSync(publicFile(img.url)), img.url).toBe(true);
    }
    expect(new Set(SAMPLE_AI_MODELS.map((m) => m.skinTone)).size).toBe(SAMPLE_AI_MODELS.length);
  });

  it("answers the admin's changes as the API does, without storing them", () => {
    const created = sampleAiModels.created({ ...emptyModelInput(40), name: "Test", origin: "X" });
    expect(created).toMatchObject({ name: "Test", isDefault: false, images: [], poses: [] });
    expect(SAMPLE_AI_MODELS.some((m) => m.id === created.id)).toBe(false);

    const second = SAMPLE_AI_MODELS[1];
    const made = sampleAiModels.madeDefault(second.id);
    expect(made?.isDefault).toBe(true);
    // One default per audience once the page merges the answer.
    const library = upsertModel(SAMPLE_AI_MODELS, made!);
    expect(library.filter((m) => m.isDefault).map((m) => m.id)).toEqual([second.id]);

    const withHand = sampleAiModels.attached(second.id, "HAND");
    expect(withHand?.poses).toEqual(expect.arrayContaining(["HALF_PORTRAIT", "HAND"]));
    const photo = SAMPLE_AI_MODELS[1].images[0];
    expect(sampleAiModels.removed(second.id, photo.id)?.images).toEqual([]);

    const off = sampleAiModels.updated(1, {
      ...emptyModelInput(10),
      name: "Aylin",
      origin: "X",
      active: false,
    });
    expect(off).toMatchObject({ active: false, isDefault: false });
    expect(sampleAiModels.madeDefault(999)).toBeNull();
  });

  it("shows one approved on-model image after the original photo, labelled as AI", () => {
    const product = PRODUCTS.find((p) => p.id === AI_IMAGE_PRODUCT_ID)!;
    expect(product.images[0].aiGenerated).toBe(false);
    const ai = product.images.filter((img) => img.aiGenerated);
    expect(ai).toHaveLength(1);
    expect(ai[0]).toMatchObject({ onModel: true });
    expect(existsSync(publicFile(ai[0].url))).toBe(true);
    // Its skin mask, for the skin tone slider (#672); no other photo has one.
    expect(existsSync(publicFile(ai[0].skinMask!))).toBe(true);
    expect(PRODUCTS.flatMap((p) => p.images).filter((img) => img.skinMask)).toHaveLength(1);
    // Only this product: the rest of the demo catalog stays real photos.
    expect(PRODUCTS.filter((p) => p.images.some((img) => img.aiGenerated))).toHaveLength(1);
  });

  it("marks that product in the admin's moderation queue", async () => {
    expect(sampleProduct(AI_IMAGE_PRODUCT_ID)?.hasAiImage).toBe(true);
    const { content } = await adminApi.products({ status: "ALL" });
    const others = content.filter((p) => p.id !== AI_IMAGE_PRODUCT_ID);
    expect(others.every((p) => !p.hasAiImage)).toBe(true);
  });

  it("has a connected status and a result that waits for approval, for tests", () => {
    expect(CONNECTED_AI_STATUS.configured).toBe(true);
    expect(REVIEW_REQUIRED_JOB.status).toBe("REVIEW_REQUIRED");
    expect(REVIEW_REQUIRED_JOB.assets.every((a) => a.aiGenerated)).toBe(true);
  });
});
