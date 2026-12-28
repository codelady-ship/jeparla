import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import SignedInMenu from "./signed-in-menu";

const calls: string[] = [];
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
  useRouter: () => ({
    replace: (to: string) => calls.push(`replace ${to}`),
    refresh: () => calls.push("refresh"),
  }),
}));
vi.mock("@/lib/auth/actions", () => ({
  signOut: async () => {
    calls.push("signOut");
  },
}));

beforeEach(() => {
  calls.length = 0;
});

it("a sign-out drops the pages the router keeps, after the session has ended", async () => {
  render(
    <SignedInMenu
      session={{ name: "Test", email: "t@example.com", role: "MERCHANT" }}
      labels={
        {
          account: "Account",
          dashboard: "Dashboard",
          favorites: "Favorites",
          myAccount: "My account",
          logout: "Sign out",
        } as React.ComponentProps<typeof SignedInMenu>["labels"]
      }
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Account" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
  await waitFor(() => expect(calls).toEqual(["signOut", "replace /", "refresh"]));
});
