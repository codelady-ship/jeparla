import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountMenu, type AccountLabels } from "./account-menu";
import { VerifyEmailBanner } from "./verify-email-banner";
// Read once here, so the later `import()` needs no real time.
import "./signed-in-menu";

const { push, files } = vi.hoisted(() => ({ push: vi.fn(), files: { there: false } }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    children,
    prefetch: _,
    ...props
  }: React.ComponentProps<"a"> & { prefetch?: boolean }) => <a {...props}>{children}</a>,
  useRouter: () => ({ push }),
}));
vi.mock("@/lib/auth/client", () => ({
  useSession: () => ({
    status: "ready",
    session: { name: "Test", email: "t@example.com", role: "USER", emailVerified: false },
  }),
}));
// The file of the code, there or not: what a refused script does to `import()`.
vi.mock("@/lib/use-chunk", async (original) => {
  const real = await original<typeof import("@/lib/use-chunk")>();
  const { useCallback, useEffect } = await import("react");
  const useChunk = (load: () => Promise<unknown>) =>
    real.useChunk(
      useCallback(async () => {
        if (!files.there) throw new Error("refused");
        return load();
      }, [load]),
    );
  const useOwnChunk = (load: () => Promise<unknown>, wanted = true) => {
    const { chunk, request } = useChunk(load);
    useEffect(() => {
      if (wanted) void request();
    }, [wanted, request]);
    return chunk;
  };
  return { ...real, useChunk, useOwnChunk };
});

const labels: AccountLabels = {
  login: "Sign in",
  account: "Account",
  dashboard: "Dashboard",
  favorites: "Favorites",
  myAccount: "My account",
  logout: "Sign out",
};
const later = () => act(() => vi.advanceTimersByTimeAsync(2_000));

beforeEach(() => {
  files.there = false;
  push.mockClear();
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

it("never offers to sign in to someone signed in, and opens the menu on the next press (#556)", async () => {
  render(<AccountMenu labels={labels} />);
  await later();
  expect(screen.queryByLabelText(labels.login)).toBeNull();
  files.there = true;
  fireEvent.click(screen.getByRole("link", { name: labels.account }));
  await later();
  vi.useRealTimers();
  expect(await screen.findByRole("menuitem", { name: labels.logout })).toBeInTheDocument();
  expect(push).not.toHaveBeenCalled();
});

it("goes to the account page when the menu does not come at all", async () => {
  render(<AccountMenu labels={labels} />);
  await later();
  fireEvent.click(screen.getByRole("link", { name: labels.account }));
  await later();
  expect(push).toHaveBeenCalledWith("/account");
});

it("keeps the e-mail reminder without its button when the code does not come (#555)", async () => {
  render(<VerifyEmailBanner text="Confirm" detail="Later is fine" resend={{} as never} />);
  await later();
  expect(screen.getByText("Later is fine")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});
