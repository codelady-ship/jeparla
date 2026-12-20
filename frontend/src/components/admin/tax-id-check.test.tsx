import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "../../../messages/en.json";
import type { AdminStore } from "@/types/admin";
import { TaxIdCheckMark } from "./tax-id-check";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ refresh }) }));

const store = {
  id: 4,
  name: "Store",
  taxId: "1234567802",
  taxIdBefore: "1234567801",
  taxIdNeedsCheck: true,
} as AdminStore;

function show(onDone = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ Admin: messages.Admin }}>
      <TaxIdCheckMark store={store} onDone={onDone} />
    </NextIntlClientProvider>,
  );
  return onDone;
}

describe("TaxIdCheckMark (#478)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says what to do on hover and confirms the number that was shown", async () => {
    const fetchMock = vi.fn(async () => Response.json({ taxIdNeedsCheck: false }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const onDone = show();
    await user.hover(screen.getByRole("button", { name: /Tax ID changed/ }));
    expect(await screen.findByText(/has changed: check and confirm it/)).toBeVisible();
    expect(screen.getByText("1234567801")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Checked, confirm" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ taxIdNeedsCheck: false }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/stores/4/tax-id-check",
      expect.objectContaining({ body: JSON.stringify({ taxId: "1234567802" }) }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("keeps the mark when the seller changed the number again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ errors: { form: "conflict" } }, { status: 409 })),
    );
    const user = userEvent.setup();
    const onDone = show();
    await user.click(screen.getByRole("button", { name: /Tax ID changed/ }));
    await user.click(await screen.findByRole("button", { name: "Checked, confirm" }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(onDone).not.toHaveBeenCalled();
  });
});
