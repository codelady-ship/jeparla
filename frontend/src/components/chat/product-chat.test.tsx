import { act, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, expect, it, vi } from "vitest";
import messages from "../../../messages/az.json";
import { setSession } from "@/lib/auth/client";
import { forgetChats } from "@/lib/merchant/chat/forget";
import { TEST_OPTIONS } from "@/lib/merchant/chat/test-options";
import { ProductChat, type ProductChatProps } from "./product-chat";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), refresh }),
}));

beforeEach(() => {
  localStorage.clear();
  refresh.mockClear();
  vi.stubGlobal("fetch", async (path: string) =>
    Response.json(
      path.endsWith("/sync")
        ? { version: 1, stored: true }
        : { version: 0, state: null, messages: [], hasOlder: false },
    ),
  );
  window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

/** What the server sends for one page view: new objects every time. */
const props = (id: number): ProductChatProps => ({
  store: { id, name: "Test", note: null, videoSharing: null },
  documentsNeeded: false,
  options: TEST_OPTIONS,
  drafts: [
    { key: "d1", draftId: 1, text: "Qızıl sırğa 585, 3,2 q, 450 azn", name: "Leyla sırğası" },
  ],
  draftUrls: {},
  news: null,
  returned: [],
  shareUrl: null,
  media: { onModel: false, studio: false },
});
const chat = (p: ProductChatProps) => (
  <NextIntlClientProvider locale="az" messages={messages}>
    <ProductChat {...p} />
  </NextIntlClientProvider>
);
const kept = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));

it("a page left open writes nothing back after a sign-out, and the products return with the next sign-in", async () => {
  const user = { name: "Test", email: "t@example.com", role: "MERCHANT" as const };
  act(() => setSession(user));
  const old = props(1);
  const { rerender } = render(chat(old));
  expect((await screen.findByRole("article")).textContent).toContain("Leyla sırğası");
  expect(kept()).toEqual(["jeparla-product-chat:1"]);

  act(() => {
    forgetChats();
    setSession(null);
  });
  rerender(chat(old));
  // Also an answer that was on its way.
  rerender(chat(props(1)));
  expect(kept()).toEqual([]);
  expect(document.body.textContent).not.toContain("Leyla");

  act(() => setSession(user));
  expect(kept()).toEqual([]);
  expect(refresh).toHaveBeenCalled();
  rerender(chat(props(1)));
  expect((await screen.findByRole("article")).textContent).toContain("Leyla sırğası");
  expect(kept()).toEqual(["jeparla-product-chat:1"]);
});
