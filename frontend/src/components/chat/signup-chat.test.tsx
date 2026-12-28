import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, expect, it, vi } from "vitest";
import messages from "../../../messages/az.json";
import { forgetChats } from "@/lib/merchant/chat/forget";
import { SignupChat } from "./signup-chat";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

beforeEach(() => {
  localStorage.clear();
  window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

it("a sign-out empties a sign-up that is still in memory", async () => {
  const user = userEvent.setup();
  render(
    <NextIntlClientProvider locale="az" messages={messages}>
      <SignupChat />
    </NextIntlClientProvider>,
  );
  await user.type(screen.getByRole("textbox"), "Aysel Test{Enter}");
  await user.type(screen.getByRole("textbox"), "0501234567{Enter}");
  expect(screen.getByRole("log").textContent).toContain("Aysel Test");
  act(() => forgetChats());
  expect(document.body.textContent).not.toMatch(/Aysel Test|994501234567/);
});
