import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import { ProfileForm } from "./profile-form";

vi.mock("@/i18n/navigation", () => ({
  Link: "a",
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const initial = {
  name: "Muncuq Evi",
  whatsapp: "+994500000001",
  city: "Bakı",
  address: "Nizami 5",
  social: "",
  description: "",
  openingHours: "",
  mapLink: "",
  sellerKind: "FASHION",
} as unknown as Parameters<typeof ProfileForm>[0]["initial"];

function show(hasTaxId: boolean) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ProfileForm initial={initial} hasTaxId={hasTaxId} />
    </NextIntlClientProvider>,
  );
  return within(screen.getByRole("group", { name: "We make to order" }));
}

describe("ProfileForm, jewelry made to order (#464)", () => {
  it("is closed without a tax ID, and says why", () => {
    const makes = show(false);
    expect(makes.getByLabelText("Gold jewelry")).toBeDisabled();
    expect(makes.getByText(/Only a store with a tax ID/)).toBeVisible();
    // Repairs stay open to every store.
    const repairs = within(screen.getByRole("group", { name: "We repair" }));
    expect(repairs.getByLabelText("Gold jewelry")).toBeEnabled();
  });

  it("is open with a tax ID", () => {
    const makes = show(true);
    expect(makes.getByLabelText("Gold jewelry")).toBeEnabled();
    expect(makes.queryByText(/Only a store with a tax ID/)).toBeNull();
  });
});
