import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_INPUT } from "@/lib/merchant/draft";
import type { PricingInput, ProductInput } from "@/types/merchant";
import az from "../../../messages/az.json";
import { ProductForm } from "./product-form";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ refresh }),
}));

const t = az.Merchant.form;
const rule = (minPrice: string, maxPrice: string): PricingInput => ({
  laborPerGram: "0.00",
  laborFixed: "0.00",
  stonePrice: "0.00",
  markupPercent: "0.00",
  minPrice,
  maxPrice,
});
const size = (key: string, name: string, weightGrams: string, r: PricingInput) => ({
  key,
  size: name,
  weightGrams,
  price: "1.00",
  stockStatus: "IN_STOCK" as const,
  rule: r,
});
const product: ProductInput = {
  ...EMPTY_INPUT,
  images: [{ id: "img1", url: "https://cdn/1.jpg", name: "1" }],
  seenImages: [1],
  name: "Köhnə ad",
  category: "rings",
  metal: "GOLD",
  fineness: "3",
  pricingMode: "METAL_LINKED",
  pricing: rule("160.00", "240.00"),
  pricingBase: rule("160.00", "240.00"),
  variants: [
    size("v11", "S", "2", rule("160.00", "240.00")),
    size("v12", "L", "10", rule("800.00", "1200.00")),
  ],
};

const form = (draftKey: string, initial: ProductInput, mode: "visible" | "hidden" = "visible") => (
  <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
    <Activity mode={mode}>
      <ProductForm
        draftKey={draftKey}
        storeId={1}
        initial={initial}
        productId={Number(draftKey)}
        productStatus="APPROVED"
        categories={[{ value: "rings", label: "Üzüklər" }]}
        finenesses={[{ value: "3", label: "585", metal: "GOLD", fineness: 585 }]}
        sellerApproved
        requireDocs={false}
        quotes={{ GOLD: { pricePerGram: "200.00", date: "2026-12-23" } }}
      />
    </Activity>
  </NextIntlClientProvider>
);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fetchMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  refresh.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("ProductForm", () => {
  it("shows the price of each size with its own limits and says that they differ (#530)", () => {
    render(form("30", product));
    click(t.back);
    click(t.back);
    // S: 2 g x 0.585 x 200 = 234; L: 10 g x 0.585 x 200 = 1170, not cut to the 240 of S.
    expect(screen.getAllByText(/^1.?170/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(t.pricing.hints.perSize)).toHaveLength(2);
  });

  it("opens again with what was saved, not with the first version (#528)", async () => {
    fetchMock.mockResolvedValue(Response.json({ id: 31, status: "APPROVED" }));
    const { rerender } = render(form("31", product));
    click(t.saveDraft);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    // Another page, then back: the hidden form comes to life with the product of the server.
    rerender(form("31", product, "hidden"));
    await act(async () => rerender(form("31", { ...product, name: "Yeni ad" })));
    for (let i = 0; i < 3; i++) click(t.back);
    expect(screen.getByLabelText(t.fields.name)).toHaveValue("Yeni ad");
    expect(screen.queryByText(t.outdated)).not.toBeInTheDocument();
  });

  it("stops at the stones step for a certificate number without its laboratory (#540)", async () => {
    const stone = {
      key: "s0",
      type: "DIAMOND" as const,
      origin: "NATURAL" as const,
      carat: "",
      count: "1",
      certificateLab: "",
      certificateNumber: "123",
    };
    render(form("32", { ...product, stones: [stone] }));
    click(t.saveDraft);
    expect(await screen.findByText(az.Merchant.errors.certificateLabRequired)).toBeInTheDocument();
    await waitFor(() => expect(document.getElementById("s-s0-lab")).toHaveFocus());
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
