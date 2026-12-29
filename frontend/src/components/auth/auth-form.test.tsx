import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AuthForm } from "./auth-form";

const calls: string[] = [];
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({
    replace: (to: string) => calls.push(`replace ${to}`),
    refresh: () => calls.push("refresh"),
  }),
}));
vi.mock("@/lib/auth/actions", () => ({
  postAuth: async () => ({ ok: true, session: { name: "T", email: "t@e.az", role: "MERCHANT" } }),
}));

it("a sign-in drops the pages the router keeps of whoever was here before (#648)", async () => {
  window.history.replaceState(null, "", "/az/login");
  render(
    <AuthForm
      kind="login"
      labels={{
        fields: { login: "Login", password: "Password" },
        hints: {},
        errors: {},
        submit: "Sign in",
        pending: "Wait",
        showPassword: "Show",
        hidePassword: "Hide",
        showConfirm: "Show again",
        hideConfirm: "Hide again",
      }}
    />,
  );
  fireEvent.change(screen.getByLabelText("Login"), { target: { value: "t@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Test12345!" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => expect(calls).toEqual(["replace /merchant"]));
  window.history.replaceState(null, "", "/az/merchant");
  await waitFor(() => expect(calls).toEqual(["replace /merchant", "refresh"]));
});
