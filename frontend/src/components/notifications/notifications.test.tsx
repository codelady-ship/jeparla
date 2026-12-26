import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import az from "../../../messages/az.json";
import { NotificationItems } from "./notification-items";
import { NotificationPager } from "./notification-pager";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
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
