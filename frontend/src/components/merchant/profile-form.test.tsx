import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

function show(taxId: string) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ProfileForm initial={{ ...initial, taxId }} />
    </NextIntlClientProvider>,
  );
  return within(screen.getByRole("group", { name: "We make to order" }));
}

describe("ProfileForm, jewelry made to order (#464)", () => {
  it("is closed without a tax ID, and says why", () => {
    const makes = show("");
    expect(makes.getByLabelText("Gold jewelry")).toBeDisabled();
    expect(makes.getByText(/Only a store with a tax ID/)).toBeVisible();
    // Repairs stay open to every store.
    const repairs = within(screen.getByRole("group", { name: "We repair" }));
    expect(repairs.getByLabelText("Gold jewelry")).toBeEnabled();
  });

  it("is open with a tax ID", () => {
    const makes = show("1234567802");
    expect(makes.getByLabelText("Gold jewelry")).toBeEnabled();
    expect(makes.queryByText(/Only a store with a tax ID/)).toBeNull();
  });
});

describe("ProfileForm, tax ID (#469)", () => {
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const type = (value: string) =>
    fireEvent.change(screen.getByLabelText(/^Tax ID/), { target: { value } });

  it("refuses a made-up number before anything is sent", () => {
    const fetched = vi.spyOn(globalThis, "fetch");
    show("");
    type("1234567890");
    save();
    expect(screen.getByText(/This tax ID is not correct/)).toBeVisible();
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it("opens jewelry to order as soon as a number is written", () => {
    const makes = show("");
    type("1234567802");
    expect(makes.getByLabelText("Gold jewelry")).toBeEnabled();
  });

  it("sends an older number that did not change", () => {
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({}, { status: 500 }));
    show("1234567890");
    save();
    expect(fetched).toHaveBeenCalledOnce();
    fetched.mockRestore();
  });
});

describe("ProfileForm, branches (#474)", () => {
  it("refuses a branch without a real mobile number and offers to test a real one", () => {
    const fetched = vi.spyOn(globalThis, "fetch");
    show("");
    fireEvent.click(screen.getByRole("button", { name: "Add a branch" }));
    const branch = within(screen.getByRole("group", { name: "Branch 1" }));
    const phone = branch.getByLabelText("Manager's number");
    fireEvent.change(branch.getByLabelText("City"), { target: { value: "Bakı" } });
    fireEvent.change(branch.getByLabelText("Address"), { target: { value: "Nizami 12" } });
    fireEvent.change(phone, { target: { value: "012 345 67 89" } });
    expect(branch.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(phone).toBeInvalid();
    expect(fetched).not.toHaveBeenCalled();

    fireEvent.change(phone, { target: { value: "050 123 45 67" } });
    const test = branch.getByRole("link", { name: /Test the number/ });
    expect(test).toHaveAttribute("href", expect.stringContaining("wa.me/994501234567"));
    fireEvent.click(branch.getByLabelText("This number has WhatsApp"));
    expect(test).toHaveAttribute("href", "tel:+994501234567");

    fireEvent.click(branch.getByRole("button", { name: "Branch 1: remove" }));
    expect(screen.queryByRole("group", { name: "Branch 1" })).toBeNull();
  });
});

describe("ProfileForm, saved twice (#477)", () => {
  it("saves again when the API answers a null tax ID", async () => {
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        Response.json({ profile: { ...initial, instagram: "", taxId: null } }),
      );
    const saved = () => fetched.mock.calls.filter(([url]) => url === "/api/merchant/profile");
    show("");
    fetched.mockClear();
    const button = screen.getByRole("button", { name: "Save" });
    fireEvent.click(button);
    await waitFor(() => expect(saved()).toHaveLength(1));
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(saved()).toHaveLength(2));
    fetched.mockRestore();
  });
});
