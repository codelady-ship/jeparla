import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelChoice } from "@/types/ai";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { StoreModelsCard } from "./store-models-card";

const t = az.Merchant.profile.storeModels;

const model = (id: number): ModelChoice => ({
  id,
  name: `Model ${id}`,
  imageUrl: `/m${id}.jpg`,
});

const MODELS = Array.from({ length: 10 }, (_, i) => model(i + 1));
const count = (n: number) =>
  t.picker.count.replace("{count}", String(n)).replace("{total}", String(MODELS.length));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const boxes = () => screen.getAllByRole("checkbox");

const renderCard = (initial: number[] = []) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <StoreModelsCard models={MODELS} initial={initial} />
    </NextIntlClientProvider>,
  );

afterEach(() => vi.unstubAllGlobals());

describe("StoreModelsCard (#496)", () => {
  it("steps through the library four at a time and keeps the picks", () => {
    renderCard();
    expect(boxes()).toHaveLength(4);
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 1" }));
    click(t.picker.next);
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 5" }));
    click(t.picker.next);
    expect(boxes().map((b) => b.closest("label")?.textContent)).toEqual(["Model 9", "Model 10"]);
    click(t.picker.next);
    expect(screen.getByRole("checkbox", { name: "Model 1" })).toBeChecked();
    expect(screen.getByText(count(2))).toBeVisible();
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 1" }));
    expect(screen.getByRole("checkbox", { name: "Model 1" })).not.toBeChecked();
    click(t.picker.prev);
    expect(screen.getByRole("checkbox", { name: "Model 9" })).toBeInTheDocument();
  });

  it("picks all models at once and clears them", () => {
    renderCard([3]);
    click(t.picker.all);
    expect(screen.getByText(count(10))).toBeVisible();
    for (const box of boxes()) expect(box).toBeChecked();
    expect(screen.getByRole("button", { name: t.picker.all })).toBeDisabled();
    click(t.picker.clear);
    expect(screen.getByText(count(0))).toBeVisible();
    for (const box of boxes()) expect(box).not.toBeChecked();
  });

  it("has every text in az, en and ru", () => {
    for (const m of [en, ru]) {
      expect(Object.keys(m.Merchant.profile.storeModels.errors)).toEqual(Object.keys(t.errors));
      expect(Object.keys(m.Merchant.profile.storeModels.picker)).toEqual(Object.keys(t.picker));
      expect(Object.keys(m.Sell.models)).toEqual(Object.keys(az.Sell.models));
    }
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

  it.each([
    ["ai.store_models", 400, t.errors.store_models],
    ["ai.model_inactive", 400, t.errors.model_inactive],
    ["sessionExpired", 401, t.errors.sessionExpired],
    ["unavailable", 503, t.errors.unavailable],
    ["Qısa müddətdə çox cəhd edilib.", 429, "Qısa müddətdə çox cəhd edilib."],
    ["unknown.code", 400, t.errors.server],
  ])("shows why saving failed: %s", async (form, status, text) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ errors: { form } }, { status })),
    );
    renderCard();
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 2" }));
    fireEvent.click(screen.getByRole("button", { name: t.save }));
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
  });
});
