import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import type { VerificationRequest } from "@/types/admin";
import az from "../../../messages/az.json";
import { VerificationList } from "./verification-list";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const row = (id: string, check: VerificationRequest["check"]): VerificationRequest => ({
  id,
  store: { id: 4, name: check === "seller" ? "Günəş" : "Lalə", city: "Bakı" },
  check,
  documents: [],
  submittedAt: "2026-12-23T20:30:00Z",
  status: "REJECTED",
  note: null,
});

afterEach(() => vi.unstubAllGlobals());

/** #525: the seller corrected the data after a rejection; the admin verifies them from the list. */
it("verifies a rejected seller, not a rejected document", async () => {
  const fetch = vi.fn(async () => Response.json({ status: "VERIFIED", note: null }));
  vi.stubGlobal("fetch", fetch);
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <VerificationList
        rows={[row("s4", "seller"), row("0b6c3c1e-8a4e-4c55-9a43-1c0e6b0d2f11", "documents")]}
        live
        initialQuery=""
        initialStatus="REJECTED"
      />
    </NextIntlClientProvider>,
  );
  const verify = screen.getAllByRole("button");
  expect(verify.map((b) => b.getAttribute("aria-label"))).toEqual(["Təsdiqlə: Günəş"]);
  fireEvent.click(verify[0]);
  fireEvent.click(screen.getByRole("button", { name: az.Admin.actions.verify }));
  await waitFor(() => expect(screen.queryByText("Günəş")).toBeNull());
  expect(fetch).toHaveBeenCalledWith(
    "/api/admin/verifications/s4",
    expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ action: "verify", reason: "" }),
    }),
  );
});

/** #638: "no VOEN" is said where a VOEN belongs, and not on the expertise of a product. */
it("says that a store has no VOEN on its application and documents only", () => {
  const owner = { name: "Test Satıcı", contact: null, taxId: null };
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <VerificationList
        rows={[
          { ...row("s4", "seller"), owner },
          { ...row("d1", "documents"), taxId: null },
          { ...row("e1", "expertise"), product: { id: 7, name: "Üzük" } },
        ]}
        live
        initialQuery=""
        initialStatus="REJECTED"
      />
    </NextIntlClientProvider>,
  );
  const says = screen
    .getAllByRole("listitem")
    .map((item) => item.textContent?.includes(az.Admin.stores.taxIdNone));
  expect(says).toEqual([true, true, false]);
});
