import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiModel } from "@/types/ai";
import az from "../../../messages/az.json";
import { StoreModelsCard } from "./store-models-card";

const t = az.Merchant.profile.storeModels;

const model = (id: number): AiModel => ({
  id,
  name: `Model ${id}`,
  audience: "WOMEN",
  skinTone: "MEDIUM",
  style: "CLASSIC",
  origin: "test",
  active: true,
  isDefault: false,
  sortOrder: id,
  poses: ["HALF_PORTRAIT"],
  images: [{ id: id * 10, url: `/m${id}.jpg`, pose: "HALF_PORTRAIT", width: 800, height: 1000 }],
});

const MODELS = [model(1), model(2), model(3)];

const renderCard = (initial: number[] = []) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <StoreModelsCard models={MODELS} initial={initial} />
    </NextIntlClientProvider>,
  );

afterEach(() => vi.unstubAllGlobals());

describe("StoreModelsCard (#496)", () => {
  it("lets the store pick at most two models", () => {
    renderCard();
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 1" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 3" }));
    expect(screen.getByRole("checkbox", { name: "Model 2" })).toBeDisabled();
    expect(screen.getByText(t.count.replace("{count}", "2").replace("{max}", "2"))).toBeVisible();
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 1" }));
    expect(screen.getByRole("checkbox", { name: "Model 2" })).toBeEnabled();
  });

  it("saves the picks in order", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json([model(3), model(1)]));
    vi.stubGlobal("fetch", fetch);
    renderCard();
    const save = screen.getByRole("button", { name: t.save });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 3" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 1" }));
    fireEvent.click(save);
    await waitFor(() => expect(save).toBeDisabled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/merchant/ai/store-models",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ modelIds: [3, 1] }) }),
    );
  });

  it("shows why a pick was refused", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ errors: { form: "ai.model_inactive" } }, { status: 400 }),
        ),
    );
    renderCard();
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 2" }));
    fireEvent.click(screen.getByRole("button", { name: t.save }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.model_inactive);
  });
});
