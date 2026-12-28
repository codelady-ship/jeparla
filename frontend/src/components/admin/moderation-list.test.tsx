import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModerationItem } from "@/types/admin";
import az from "../../../messages/az.json";
import { ModerationList } from "./moderation-list";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/products",
}));

const b = az.Admin.products.bulk;

const row = (id: number): ModerationItem => ({
  id,
  slug: `p-${id}`,
  name: { az: `Məhsul ${id}`, en: `Product ${id}`, ru: `Товар ${id}` },
  imageUrl: null,
  store: { id: 2, name: "Mağaza" },
  metal: null,
  fineness: null,
  priceFrom: null,
  submittedAt: "2026-12-21",
  status: "IN_REVIEW",
  note: null,
});

const DATA = {
  content: [row(1), row(2), row(3)],
  page: 0,
  size: 50,
  totalElements: 3,
  totalPages: 1,
};

const renderList = () =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <ModerationList data={DATA} initialQuery="" initialStatus="IN_REVIEW" />
    </NextIntlClientProvider>,
  );

afterEach(() => vi.unstubAllGlobals());

describe("ModerationList bulk approval (#505)", () => {
  it("approves every picked product after one confirmation and lists the refused ones", async () => {
    const fetch = vi.fn(async (url: string) =>
      url.endsWith("/2")
        ? Response.json({ errors: { form: "admin.declaration_missing" } }, { status: 409 })
        : Response.json({ status: "APPROVED", note: null }),
    );
    vi.stubGlobal("fetch", fetch);
    renderList();

    fireEvent.click(screen.getByRole("checkbox", { name: b.all.replace("{count}", "3") }));
    fireEvent.click(screen.getByRole("button", { name: b.approve.replace("{count}", "3") }));
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: b.yes }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Məhsul 2");
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/products/1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ action: "approve" }) }),
    );
  });

  it("moves focus to the confirmation and back to the approve button (#510)", async () => {
    vi.stubGlobal("fetch", vi.fn());
    renderList();

    fireEvent.click(screen.getByRole("checkbox", { name: b.all.replace("{count}", "3") }));
    const approve = screen.getByRole("button", { name: b.approve.replace("{count}", "3") });
    fireEvent.click(approve);
    expect(screen.getByRole("button", { name: b.yes })).toHaveFocus();
    expect(screen.getByRole("group", { name: /saytda görünəcək/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: b.cancel }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: b.approve.replace("{count}", "3") })).toHaveFocus(),
    );
  });

  it("approves only the products the admin picked", async () => {
    const fetch = vi.fn(async () => Response.json({ status: "APPROVED", note: null }));
    vi.stubGlobal("fetch", fetch);
    renderList();

    fireEvent.click(screen.getByRole("checkbox", { name: b.pick.replace("{name}", "Məhsul 3") }));
    fireEvent.click(screen.getByRole("button", { name: b.approve.replace("{count}", "1") }));
    fireEvent.click(screen.getByRole("button", { name: b.yes }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith("/api/admin/products/3", expect.anything());
  });
});
