import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import az from "../../../messages/az.json";
import { ChangePassword } from "./change-password";

const replace = vi.fn();
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/merchant/profile",
  useRouter: () => ({ replace, refresh: vi.fn(), push: vi.fn() }),
}));

const P = az.PasswordChange;

function open(current: string, next: string, confirm = next) {
  render(
    <NextIntlClientProvider locale="az" messages={{ PasswordChange: P }}>
      <ChangePassword />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: P.button }));
  fireEvent.change(screen.getByLabelText(P.currentPassword), { target: { value: current } });
  fireEvent.change(screen.getByLabelText(P.newPassword), { target: { value: next } });
  fireEvent.change(screen.getByLabelText(P.confirm), { target: { value: confirm } });
  fireEvent.click(screen.getByRole("button", { name: P.submit }));
}

afterEach(() => {
  vi.restoreAllMocks();
  replace.mockReset();
});

describe("ChangePassword (#491)", () => {
  it("sends the passwords and asks to sign in again", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    open("parol123", "yeniparol456");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?next=%2Fmerchant%2Fprofile"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/account/password");
  });

  /** #493: the window leaves the page, and with it the form next to it. */
  it("warns only about a form with unsaved changes", () => {
    const form = document.body.appendChild(document.createElement("form"));
    open("", "");
    expect(screen.queryByText(P.unsaved)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: P.cancel }).at(-1)!);
    form.setAttribute("data-unsaved", "");
    fireEvent.click(screen.getByRole("button", { name: P.button }));
    expect(screen.getByText(P.unsaved)).toBeTruthy();
    form.remove();
  });

  it("gives every eye button its own name", () => {
    open("", "");
    for (const name of Object.values(P.showOf))
      expect(screen.getAllByRole("button", { name })).toHaveLength(1);
  });

  it("does not send a different repeat", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    open("parol123", "yeniparol456", "yeniparol457");
    expect(await screen.findByText(P.errors.passwordMismatch)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows a wrong current password under its field", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { errors: { currentPassword: "Şifrə düzgün deyil.", form: "Şifrə düzgün deyil." } },
        { status: 400 },
      ),
    );
    open("yanlis123", "yeniparol456");
    expect((await screen.findAllByText("Şifrə düzgün deyil.")).length).toBe(1);
    expect(replace).not.toHaveBeenCalled();
  });
});
