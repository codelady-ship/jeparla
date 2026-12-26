import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiSourceImages, toProductInput, type BackendProduct } from "@/lib/merchant/backend";
import type { AiJob, AiModel, AiStatus } from "@/types/ai";
import az from "../../../messages/az.json";
import { AiStudio } from "./ai-studio";

const t = az.Merchant.ai;

const OFF: AiStatus = {
  configured: false,
  provider: "none",
  dailyLimit: 10,
  usedToday: 0,
  maxAttempts: 3,
  studioLook: false,
};
const ON: AiStatus = { ...OFF, configured: true, provider: "gemini" };

const MODEL: AiModel = {
  id: 1,
  name: "Leyla",
  audience: "WOMEN",
  skinTone: "MEDIUM",
  style: "CLASSIC",
  origin: "test",
  active: true,
  isDefault: true,
  sortOrder: 0,
  poses: ["NECK"],
  images: [{ id: 10, url: "/m1.jpg", pose: "NECK", width: 800, height: 1000 }],
};

/** The photos as the studio page gets them: stored product, form input ("img5"), studio (#531). */
const IMAGES = aiSourceImages(
  toProductInput(
    {
      id: 7,
      categoryId: 1,
      name: { az: "Uzuk", en: null, ru: null },
      images: [
        { id: 4, url: "/ai-cover.jpg", sortOrder: 0, aiGenerated: true },
        { id: 5, url: "/original.jpg", sortOrder: 1 },
        { id: 12, url: "/second.jpg", sortOrder: 2 },
      ],
      variants: [],
      stones: [],
    } as unknown as BackendProduct,
    [],
  ).images,
);

afterEach(() => vi.unstubAllGlobals());

const renderStudio = (status: AiStatus, jobs: AiJob[] = []) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <AiStudio productId={7} status={status} images={IMAGES} jobs={jobs} models={[MODEL]} />
    </NextIntlClientProvider>,
  );

describe("AiStudio (#315, #316)", () => {
  it("puts on-model first and picks it by default when the provider is on", () => {
    renderStudio(ON);
    const kinds = within(screen.getByRole("group", { name: t.kindLegend })).getAllByRole("radio");
    expect(kinds[0]).toHaveAttribute("value", "VIRTUAL_TRY_ON");
    expect(kinds[0]).toBeChecked();
    expect(screen.getByRole("group", { name: t.modelLegend })).toBeEnabled();
  });

  it("shows the models to look at, with the reason, while the provider is off", () => {
    renderStudio(OFF);
    const models = screen.getByRole("group", { name: t.modelLegend });
    expect(models).toBeDisabled();
    expect(within(models).getByText(t.modelOff)).toBeInTheDocument();
    expect(within(models).getByText("Leyla")).toBeInTheDocument();
  });

  it("labels every sample as AI-generated", () => {
    renderStudio(OFF);
    const samples = screen.getByRole("heading", { name: t.samples.title }).parentElement!;
    expect(within(samples).getAllByText(t.samples.badge)).toHaveLength(3);
  });

  it("starts on the first original, offers no AI photo and sends the numeric id (#531)", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ errors: { form: "ai.quota" } }, { status: 429 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderStudio(ON);
    const photos = within(screen.getByRole("radiogroup", { name: t.sourceLegend })).getAllByRole(
      "radio",
    );
    expect(photos.map((p) => p.getAttribute("value"))).toEqual(["5", "12"]);
    expect(photos[0]).toBeChecked();
    fireEvent.click(photos[1]);
    fireEvent.click(screen.getByRole("button", { name: t.create }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({
      productId: 7,
      sourceImageId: 12,
    });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("shows the original next to a result waiting for review", () => {
    const job: AiJob = {
      id: 3,
      productId: 7,
      sourceImageId: 5,
      kind: "VIRTUAL_TRY_ON",
      modelId: 1,
      status: "REVIEW_REQUIRED",
      attempts: 1,
      maxAttempts: 3,
      errorCode: null,
      canRetry: false,
      createdAt: "2026-12-01T10:00:00Z",
      updatedAt: "2026-12-01T10:01:00Z",
      assets: [
        {
          id: 9,
          previewUrl: "/result.jpg",
          width: 800,
          height: 1000,
          productImageId: null,
          aiGenerated: true,
        },
      ],
    };
    renderStudio(ON, [job]);
    expect(
      screen.getByRole("button", { name: t.compare.zoom.replace("{label}", t.compare.original) }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: t.compare.zoom.replace("{label}", t.resultAlt.replace("{n}", "1")),
      }),
    ).toBeInTheDocument();
  });
});
