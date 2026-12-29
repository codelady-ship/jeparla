import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MerchantProductRow } from "@/types/merchant";
import az from "../../../messages/az.json";
import { ProductDeleteButton } from "./product-delete-button";
import { ProductTable } from "./product-table";

const { refresh, replace, show } = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  show: vi.fn(),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ refresh, replace }),
}));
vi.mock("@/lib/notice", () => ({ notices: { show } }));

const t = az.Merchant.products;
const fetchMock = vi.fn();
const row = (id: number, name: string, status: MerchantProductRow["status"]) =>
  ({
    id,
    name: { az: name, en: name, ru: name },
    status,
    priceFrom: null,
    views: null,
    variantCount: 1,
    imageUrl: null,
    reviewNote: null,
    aiReviewCount: 0,
    updatedAt: "2026-12-28T10:00:00Z",
  }) as unknown as MerchantProductRow;

const renderIn = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      {ui}
    </NextIntlClientProvider>,
  );
const table = () =>
  renderIn(
    <ProductTable
      rows={[row(1, "Sınaq üzük", "APPROVED"), row(2, "Sınaq sırğa", "INACTIVE")]}
      initialQuery=""
      initialStatus="ALL"
    />,
  );
/** Phone cards and the table are both in the document; CSS shows one of them. */
const deleteButtons = (name: string) =>
  screen.queryAllByRole("button", { name: t.delete.named.replace("{name}", name) });
const confirm = () =>
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: t.delete.confirm }),
  );

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("deletes a product only after a confirmation that names it, and drops the row", async () => {
  fetchMock.mockResolvedValue(Response.json({ id: 1 }));
  table();
  expect(deleteButtons("Sınaq üzük")).toHaveLength(2);
  expect(deleteButtons("Sınaq sırğa")).toHaveLength(2);
  fireEvent.click(deleteButtons("Sınaq üzük")[0]);
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Sınaq üzük");
  expect(dialog).toHaveTextContent(t.delete.text);
  expect(fetchMock).not.toHaveBeenCalled();
  confirm();
  await waitFor(() => expect(screen.queryByText("Sınaq üzük")).toBeNull());
  expect(fetchMock.mock.calls[0][0]).toBe("/api/merchant/products/1");
  expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
  expect(show).toHaveBeenCalledWith("Sınaq üzük silindi.");
  expect(refresh).toHaveBeenCalled();
  expect(screen.getAllByText("Sınaq sırğa").length).toBeGreaterThan(0);
});

it("sends nothing when the seller cancels", () => {
  table();
  fireEvent.click(deleteButtons("Sınaq üzük")[0]);
  fireEvent.click(
    within(screen.getByRole("dialog")).getAllByRole("button", { name: t.delete.cancel })[0],
  );
  expect(fetchMock).not.toHaveBeenCalled();
  expect(deleteButtons("Sınaq üzük").length).toBeGreaterThan(0);
});

it("keeps the row and shows an error when the delete fails", async () => {
  fetchMock.mockResolvedValue(Response.json({ errors: { form: "server" } }, { status: 500 }));
  table();
  fireEvent.click(deleteButtons("Sınaq üzük")[0]);
  confirm();
  expect(await screen.findByRole("alert")).toHaveTextContent(t.delete.failed);
  expect(screen.getAllByText("Sınaq üzük").length).toBeGreaterThan(0);
  expect(show).not.toHaveBeenCalled();
});

it("hides a live product and offers to show a hidden one", async () => {
  fetchMock.mockResolvedValue(Response.json({ id: 1, status: "INACTIVE" }));
  table();
  expect(screen.getAllByRole("button", { name: "Göstər: Sınaq sırğa" })).toHaveLength(2);
  fireEvent.click(screen.getAllByRole("button", { name: "Gizlət: Sınaq üzük" })[0]);
  expect(await screen.findAllByRole("button", { name: "Göstər: Sınaq üzük" })).toHaveLength(2);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ status: "INACTIVE" });
});

it("goes back to the list after a delete on the edit page", async () => {
  fetchMock.mockResolvedValue(Response.json({ id: 7 }));
  renderIn(<ProductDeleteButton id={7} name="Sınaq boyunbağı" />);
  fireEvent.click(deleteButtons("Sınaq boyunbağı")[0]);
  confirm();
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/merchant/products"));
});

describe("why a change failed (#409)", () => {
  const failWith = (form: string, status: number) =>
    fetchMock.mockResolvedValue(Response.json({ errors: { form } }, { status }));
  const draft = () =>
    renderIn(
      <ProductTable rows={[row(3, "Qaralama", "DRAFT")]} initialQuery="" initialStatus="ALL" />,
    );

  it("shows the backend's own sentence for a status change", async () => {
    failWith("Məhsul indi dəyişdirilir.", 409);
    table();
    fireEvent.click(screen.getAllByRole("button", { name: "Gizlət: Sınaq üzük" })[0]);
    await waitFor(() => expect(show).toHaveBeenCalledWith("Məhsul indi dəyişdirilir."));
  });

  it("shows the limit when sending drafts to review", async () => {
    failWith("Qısa müddətdə çox cəhd edilib.", 429);
    draft();
    fireEvent.click(screen.getByRole("button", { name: t.bulkReview.replace("{count}", "1") }));
    await waitFor(() => expect(show).toHaveBeenCalledWith("Qısa müddətdə çox cəhd edilib."));
  });

  it("never shows a bare key for bulk prices", async () => {
    failWith("unavailable", 503);
    draft();
    fireEvent.change(screen.getByLabelText(t.bulkPricing.mode), { target: { value: "FIXED" } });
    fireEvent.submit(screen.getByLabelText(t.bulkPricing.mode).closest("form")!);
    expect(await screen.findByText(az.Merchant.errors.unavailable)).toBeInTheDocument();
    expect(screen.queryByText("unavailable")).toBeNull();
  });

  it("falls back to the general text for an unknown reason", async () => {
    failWith("server", 500);
    table();
    fireEvent.click(screen.getAllByRole("button", { name: "Gizlət: Sınaq üzük" })[0]);
    await waitFor(() => expect(show).toHaveBeenCalledWith(t.toggleFailed));
  });
});
