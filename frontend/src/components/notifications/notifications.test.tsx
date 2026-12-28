import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import az from "../../../messages/az.json";
import { NotificationItems } from "./notification-items";
import { NotificationPager } from "./notification-pager";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: keyof typeof az.Account.notifications) =>
    az.Account.notifications[key],
}));

it("shows when a notification came in Baku time (#526)", () => {
  render(
    <NotificationItems
      items={[
        {
          id: 1,
          kind: "STORE_APPROVED",
          language: "az",
          title: "Mağaza təsdiqləndi",
          body: "",
          link: null,
          createdAt: "2026-12-23T20:30:00Z",
          readAt: null,
        },
      ]}
      labels={{ unread: "Yeni", open: "Ətraflı bax" }}
    />,
  );
  expect(screen.getByText("24.12.2026 00:30")).toBeInTheDocument();
});

it("links from the 20 newest of 25 notifications to the older ones and back (#532)", async () => {
  const n = az.Account.notifications;
  const view = render(
    await NotificationPager({
      data: { page: 0, totalPages: 2 },
      path: "/account",
      hash: "notifications-title",
    }),
  );
  expect(screen.getByRole("link", { name: n.older })).toHaveAttribute(
    "href",
    "/account?page=1#notifications-title",
  );
  expect(screen.queryByRole("link", { name: n.newer })).toBeNull();

  view.rerender(
    await NotificationPager({ data: { page: 1, totalPages: 2 }, path: "/merchant/notifications" }),
  );
  expect(screen.getByRole("link", { name: n.newer })).toHaveAttribute(
    "href",
    "/merchant/notifications",
  );
  expect(screen.queryByRole("link", { name: n.older })).toBeNull();
});

it("an admin notice says how many products it stands for and that the work is done (#633)", () => {
  const notice = {
    id: 1,
    kind: "ADMIN_PRODUCTS_SENT",
    language: "az",
    title: "Yoxlamaya məhsul göndərildi: Test",
    body: "",
    link: "/admin/intake/1",
    createdAt: "2026-12-23T20:30:00Z",
    readAt: null,
    count: 3,
    handled: true,
  };
  const labels = {
    unread: "Yeni",
    open: "Ətraflı bax",
    handled: "Həll olunub",
    read: "Oxunmuş et",
    readNamed: (title: string) => `Oxunmuş et: ${title}`,
    count: (count: number) => `${count} məhsul`,
  };
  const view = render(<NotificationItems items={[notice]} labels={labels} />);
  expect(screen.getByText("3 məhsul")).toBeInTheDocument();
  expect(screen.getByText("Həll olunub")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Oxunmuş et: Yoxlamaya məhsul göndərildi: Test" }),
  ).toBeInTheDocument();
  view.rerender(
    <NotificationItems
      items={[{ ...notice, readAt: "2026-12-24T00:00:00Z", handled: null, count: 1 }]}
      labels={labels}
    />,
  );
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByText("Həll olunub")).toBeNull();
  expect(screen.queryByText("1 məhsul")).toBeNull();
});
