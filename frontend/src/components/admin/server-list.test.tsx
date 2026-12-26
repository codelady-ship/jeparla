import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminUser, AuditEntry, ModerationItem } from "@/types/admin";
import type { Page } from "@/types/api";
import az from "../../../messages/az.json";
import { AuditList } from "./audit-list";
import { ModerationList } from "./moderation-list";
import { UsersList } from "./users-list";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
const path = vi.hoisted(() => ({ now: "/admin/users" }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => router,
  usePathname: () => path.now,
}));

const page = <T,>(content: T[], rest: Partial<Page<T>> = {}): Page<T> => ({
  content,
  page: 0,
  size: 50,
  totalElements: content.length,
  totalPages: 1,
  ...rest,
});

const user = (id: number, role: AdminUser["role"] = "USER"): AdminUser => ({
  id,
  name: `Alıcı ${id}`,
  email: `u${id}@example.com`,
  phone: null,
  role,
  status: "ACTIVE",
  storeName: null,
  createdAt: "2026-12-23T20:30:00Z",
});

const entry = (id: number, action = "STORE_APPROVED"): AuditEntry => ({
  id,
  at: "2026-12-23T20:30:00Z",
  actor: "Admin",
  target: "STORE",
  targetName: `Mağaza ${id}`,
  action,
  reason: null,
});

const product = (id: number, status: ModerationItem["status"]): ModerationItem => ({
  id,
  slug: `p-${id}`,
  name: { az: `Məhsul ${id}`, en: `Product ${id}`, ru: `Товар ${id}` },
  imageUrl: null,
  store: { id: 2, name: "Mağaza" },
  metal: null,
  fineness: null,
  priceFrom: null,
  submittedAt: "2026-12-23T20:30:00Z",
  status,
  note: null,
});

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
    {node}
  </NextIntlClientProvider>
);

beforeEach(() => {
  router.replace.mockReset();
  router.refresh.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("lists the API searches and pages (#532)", () => {
  it("asks the server for the typed words instead of searching the rows it has", () => {
    vi.useFakeTimers();
    path.now = "/admin/users";
    const list = (rows: AdminUser[], q: string) =>
      wrap(<UsersList data={page(rows)} initialQuery={q} initialStatus="ALL" />);
    const view = render(list([user(1)], ""));
    const box = screen.getByRole("searchbox", { name: az.Admin.users.search });
    fireEvent.change(box, { target: { value: "u10" } });
    fireEvent.change(box, { target: { value: "u101@example.com" } });
    act(() => vi.advanceTimersByTime(300));
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith("/admin/users?q=u101%40example.com", {
      scroll: false,
    });

    // The answer replaces the rows; the field keeps what was typed.
    view.rerender(list([user(101)], "u101@example.com"));
    expect(screen.getAllByText("Alıcı 101").length).toBeGreaterThan(0);
    expect(screen.queryByText("Alıcı 1")).toBeNull();
    expect(box).toHaveValue("u101@example.com");
    // A menu link without filters clears the field too.
    view.rerender(list([user(1)], ""));
    expect(box).toHaveValue("");
  });

  it("sends the kind of target at once and starts again from the first page", () => {
    path.now = "/admin/audit";
    render(
      wrap(
        <AuditList
          data={page([entry(1)], { page: 2, totalPages: 9, totalElements: 420 })}
          initialQuery="ayzer"
          initialStatus="ALL"
        />,
      ),
    );
    fireEvent.change(screen.getByRole("combobox", { name: az.Admin.audit.targetLabel }), {
      target: { value: "PRICE" },
    });
    expect(router.replace).toHaveBeenCalledWith("/admin/audit?q=ayzer&status=PRICE", {
      scroll: false,
    });
  });

  it("links to older audit rows with the filters kept and counts all of them", () => {
    render(
      wrap(
        <AuditList
          data={page([entry(1)], { page: 1, totalPages: 9, totalElements: 420 })}
          initialQuery="ayzer"
          initialStatus="STORE"
        />,
      ),
    );
    expect(screen.getByText("420 qeyd")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: az.Admin.pager.next })).toHaveAttribute(
      "href",
      "/admin/audit?q=ayzer&status=STORE&page=2",
    );
    expect(screen.getByRole("link", { name: az.Admin.pager.prev })).toHaveAttribute(
      "href",
      "/admin/audit?q=ayzer&status=STORE",
    );
  });
});

describe("audit rows", () => {
  it("shows the time in Baku (#526) and the label of a promo action (#442)", () => {
    render(
      wrap(
        <AuditList
          data={page([entry(1, "PROMO_INFLUENCER_ADDED")])}
          initialQuery=""
          initialStatus="ALL"
        />,
      ),
    );
    expect(screen.getAllByText(/24\.12\.2026 00:30/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(az.Admin.auditCode.PROMO_INFLUENCER_ADDED).length).toBeGreaterThan(
      0,
    );
  });
});

describe("live products (#524)", () => {
  it("takes a live product down with a reason", async () => {
    path.now = "/admin/products";
    const fetch = vi.fn(async () =>
      Response.json({ status: "INACTIVE", note: "Şikayət əsaslı çıxdı." }),
    );
    vi.stubGlobal("fetch", fetch);
    render(
      wrap(
        <ModerationList
          data={page([product(7, "APPROVED")], { totalElements: 51, totalPages: 2 })}
          initialQuery=""
          initialStatus="APPROVED"
        />,
      ),
    );
    const name = az.Admin.actions.named
      .replace("{action}", az.Admin.actions.deactivate)
      .replace("{name}", "Məhsul 7");
    fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.change(screen.getByLabelText(az.Admin.reason.label), {
      target: { value: "Şikayət əsaslı çıxdı." },
    });
    fireEvent.click(screen.getByRole("button", { name: az.Admin.actions.deactivate }));
    // It leaves the list; the page is empty now while 50 more wait, so they are asked for.
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(screen.queryByText("Məhsul 7")).toBeNull();
    expect(screen.getByText("50 məhsul")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/products/7",
      expect.objectContaining({
        body: JSON.stringify({ action: "deactivate", reason: "Şikayət əsaslı çıxdı." }),
      }),
    );
  });
});

describe("role dialog (#539)", () => {
  it("offers only the roles the API gives, also for an admin", () => {
    render(wrap(<UsersList data={page([user(1, "ADMIN")])} initialQuery="" initialStatus="ALL" />));
    fireEvent.click(screen.getAllByRole("button", { name: /^Rolu dəyiş/ })[0]);
    const select = screen.getByRole("combobox", { name: az.Admin.users.newRole });
    expect([...select.querySelectorAll("option")].map((o) => o.value)).toEqual([
      "USER",
      "MERCHANT",
    ]);
  });
});
