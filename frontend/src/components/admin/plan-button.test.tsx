import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "../../../messages/en.json";
import { addMonths, bakuDay } from "@/lib/store-plan";
import type { AdminStore } from "@/types/admin";
import { PlanButton } from "./plan-button";

const today = bakuDay(new Date());
const store: AdminStore = {
  id: 4,
  slug: "s",
  name: "Store",
  city: "Baku",
  owner: "Owner",
  phone: "",
  submittedAt: "2026-09-01T09:00:00+04:00",
  status: "APPROVED",
  note: null,
  productCount: 0,
  plan: "FREE",
  planEndsOn: "2026-10-01",
  planRequestedAt: "2026-12-14T08:00:00Z",
};

describe("PlanButton (#397)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("gives premium with an extended date and closes the request", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const { plan, planEndsOn } = JSON.parse(String(init?.body)) as Record<string, string>;
      return Response.json({ plan, planEndsOn, planRequestedAt: null });
    });
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="en" messages={{ Admin: messages.Admin }}>
        <PlanButton store={store} today={today} onChange={onChange} />
      </NextIntlClientProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Change plan: Store" }));
    expect(screen.getByText(/asked for the premium plan on 14\.12\.2026/)).toBeInTheDocument();

    const date = screen.getByLabelText("Last day");
    await user.selectOptions(screen.getByLabelText("Plan"), "PREMIUM");
    // The old end is over: premium starts with a month from today.
    expect(date).toHaveValue(addMonths(today, 1));
    await user.selectOptions(screen.getByLabelText("Plan"), "FREE");
    expect(date).toHaveValue("2026-10-01");
    await user.selectOptions(screen.getByLabelText("Plan"), "PREMIUM");
    await user.click(screen.getByRole("button", { name: "+3 months" }));
    const end = addMonths(addMonths(today, 1), 3);
    expect(date).toHaveValue(end);

    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        plan: "PREMIUM",
        planEndsOn: end,
        planRequestedAt: null,
      }),
    );
    expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/stores/4/plan");
    expect(fetchMock.mock.calls[0][1]?.method).toBe("PUT");
  });

  it("closes the request of a store whose premium has ended without a new date (#416)", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      Response.json({ ...JSON.parse(String(init?.body)), planRequestedAt: null }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="en" messages={{ Admin: messages.Admin }}>
        <PlanButton store={{ ...store, plan: "PREMIUM" }} today={today} onChange={onChange} />
      </NextIntlClientProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Change plan: Store" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        plan: "PREMIUM",
        planEndsOn: "2026-10-01",
        planRequestedAt: null,
      }),
    );
  });
});
