import { fireEvent, render, screen, within } from "@testing-library/react";
import { Bell, Store } from "lucide-react";
import { expect, it, vi } from "vitest";
import { SectionNav } from "./section-nav";

let path = "/admin";
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => path,
  Link: ({ onClick, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
    />
  ),
}));

const show = () =>
  render(
    <SectionNav
      label="Sections"
      items={[
        { href: "/admin", key: "home", icon: Store },
        { href: "/admin/notifications", key: "news", icon: Bell },
      ]}
      labels={{ home: "Overview", news: "Notifications" }}
      badges={{ news: "3" }}
    />,
  );

it("names the open section, and only that one is current", () => {
  path = "/admin/notifications/7";
  show();
  expect(screen.getByRole("button")).toHaveTextContent("Notifications");
  const links = within(screen.getByRole("list")).getAllByRole("link");
  expect(links.map((l) => l.getAttribute("aria-current"))).toEqual([null, "page"]);
});

it("shows what is unread while closed, opens, and closes on Escape and on a choice", () => {
  path = "/admin";
  show();
  const button = screen.getByRole("button");
  expect(button).toHaveTextContent("3");
  expect(button).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(button);
  expect(button).toHaveAttribute("aria-expanded", "true");
  fireEvent.keyDown(screen.getByRole("list"), { key: "Escape" });
  expect(button).toHaveAttribute("aria-expanded", "false");
  expect(button).toHaveFocus();
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("link", { name: /Notifications/ }));
  expect(button).toHaveAttribute("aria-expanded", "false");
});
