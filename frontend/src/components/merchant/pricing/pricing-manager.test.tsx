// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../../../messages/en.json";
import type { MerchantProductRow } from "@/types/merchant";
import { PricingManager } from "./pricing-manager";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ refresh }) }));

const row = (id: number, variantCount: number, materialKind: "PRECIOUS" | "FASHION" = "PRECIOUS") =>
  ({
    id,
    slug: `p-${id}`,
    name: { az: `Üzük ${id}`, en: `Ring ${id}`, ru: `Кольцо ${id}` },
    imageUrl: null,
    categoryId: 1,
    status: "APPROVED",
    priceFrom: "100.00",
    variantCount,
    views: 0,
    updatedAt: "2026-12-01T00:00:00Z",
    reviewNote: null,
    materialKind,
  }) satisfies MerchantProductRow;

const azn = (amount: string) => ({ amount, currency: "AZN" });
const calls: { url: string; body: Record<string, unknown> }[] = [];
let answer: (url: string, body: Record<string, unknown>) => unknown;

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      calls.push({ url, body });
      return Response.json(answer(url, body));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = (rows: MerchantProductRow[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PricingManager rows={rows} campaigns={[]} today="2026-12-15" initialProduct={rows[0].id} />
    </NextIntlClientProvider>,
  );

describe("PricingManager", () => {
  it("saves a price rule only after its plan was shown, and only for products that can change", async () => {
    answer = (url) =>
      url.endsWith("/apply")
        ? [{ id: 1, ok: true, status: "APPROVED", code: null, message: null }]
        : {
            products: [
              {
                id: 1,
                ok: true,
                code: null,
                message: null,
                variants: [
                  {
                    id: 10,
                    sku: "a",
                    size: null,
                    weightGrams: "3.000",
                    metal: "GOLD",
                    fineness: 585,
                    pricingMode: "METAL_LINKED",
                    gramPrice: azn("200.00"),
                    quoteDate: "2026-12-15",
                    current: azn("400.00"),
                    metalValue: azn("351.00"),
                    labor: azn("0.00"),
                    stone: azn("0.00"),
                    markup: azn("70.20"),
                    markupPercent: "20",
                    minPrice: null,
                    maxPrice: null,
                    clamped: null,
                    price: azn("421.20"),
                  },
                ],
              },
              { id: 2, ok: false, code: "x", message: "Not a metal product.", variants: [] },
            ],
          };
    show([row(1, 1), row(2, 1, "FASHION")]);
    fireEvent.click(screen.getByRole("checkbox", { name: /Ring 2/ }));
    fireEvent.change(screen.getByLabelText(/Percentage on top/), { target: { value: "20" } });
    expect(screen.queryByRole("button", { name: /^Save on/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show new prices" }));
    const save = await screen.findByRole("button", { name: "Save on 1 product" });
    expect(screen.getByText(/Not a metal product/)).toBeTruthy();
    fireEvent.click(save);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls.map((c) => [c.url, c.body.ids])).toEqual([
      ["/api/merchant/pricing/preview", [1, 2]],
      ["/api/merchant/pricing/apply", [1]],
    ]);
  });

  it("asks a large discount plan in parts, then starts one campaign with every product (#386)", async () => {
    const rows = Array.from({ length: 25 }, (_, i) => row(i + 1, 5));
    answer = (url, body) =>
      url.endsWith("/preview")
        ? {
            variants: (body.productIds as number[]).map((id) => ({
              productId: id,
              variantId: id * 10,
              sku: `s${id}`,
              size: null,
              price: azn("100.00"),
              floor: azn("80.00"),
              days: [{ date: "2026-12-15", price: azn("99.00"), atFloor: false }],
            })),
          }
        : { id: 1, status: "RUNNING" };
    show(rows);
    fireEvent.click(screen.getByRole("checkbox", { name: /Select all 25/ }));
    fireEvent.change(screen.getByLabelText(/Last day/), { target: { value: "2027-03-14" } });
    fireEvent.click(screen.getByRole("button", { name: "Show the price of each day" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start discount" }));
    await waitFor(() => expect(calls).toHaveLength(3));
    expect((calls[0].body.productIds as number[]).length).toBe(22);
    expect((calls[1].body.productIds as number[]).length).toBe(3);
    expect(calls[2].url).toBe("/api/merchant/campaigns");
    expect((calls[2].body.productIds as number[]).length).toBe(25);
  });

  it("asks for an amount as the lowest price when bijouterie is chosen", () => {
    show([row(1, 1, "FASHION")]);
    expect(screen.getByLabelText(/Lowest price, ₼/)).toBeTruthy();
    expect(screen.getByText(/It has no metal value/)).toBeTruthy();
  });

  it("plans a holiday campaign from the notice: a week up to the day, under its name", async () => {
    answer = () => ({ variants: [] });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PricingManager
          rows={[row(1, 1)]}
          campaigns={[]}
          holidays={[
            { id: 1, name: { az: "Yeni il", en: "New Year", ru: "Новый год" }, date: "2027-01-01" },
            { id: 2, name: { az: "Novruz", en: "Novruz", ru: "Новруз" }, date: "2026-12-18" },
          ]}
          today="2026-12-15"
          initialProduct={1}
          initialHoliday={1}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show the price of each day" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({
      kind: "HOLIDAY",
      name: "New Year",
      startsOn: "2026-12-26",
      endsOn: "2027-01-01",
    });
    // A nearer one cannot start in the past.
    fireEvent.change(screen.getByLabelText("Which holiday?"), { target: { value: "2" } });
    expect((screen.getByLabelText(/^Start/) as HTMLInputElement).value).toBe("2026-12-15");
  });

  it("offers no holiday discount when no holiday is near", () => {
    show([row(1, 1)]);
    expect(screen.queryByText("Holiday discount")).toBeNull();
  });
});
