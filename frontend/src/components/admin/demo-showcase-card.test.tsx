import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import az from "../../../messages/az.json";
import { DemoBadge } from "@/components/stores/demo-badge";
import { DemoShowcaseCard } from "./demo-showcase-card";

const D = az.Admin.demoShowcase;

const renderWithIntl = (node: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="az" messages={az}>
      {node}
    </NextIntlClientProvider>,
  );

afterEach(() => vi.unstubAllGlobals());

describe("Demo showcase (#320)", () => {
  it("shows the demo badge text", () => {
    renderWithIntl(<DemoBadge />);
    expect(screen.getByText(az.DemoStore.badge)).toBeInTheDocument();
  });

  it("loads the showcase after a confirmation, then only removal is offered", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ stores: 0, products: 0 }))
      .mockResolvedValueOnce(Response.json({ stores: 3, products: 18 }));
    vi.stubGlobal("fetch", fetch);
    renderWithIntl(<DemoShowcaseCard />);

    const load = await screen.findByRole("button", { name: D.load });
    await waitFor(() => expect(load).toBeEnabled());
    expect(screen.getByRole("button", { name: D.remove })).toBeDisabled();

    fireEvent.click(load);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: D.load }));
    await waitFor(() =>
      expect(fetch).toHaveBeenLastCalledWith(
        "/api/admin/demo-showcase",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: D.remove })).toBeEnabled());
    expect(screen.getByRole("button", { name: D.load })).toBeDisabled();
  });
});
