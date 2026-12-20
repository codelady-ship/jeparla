import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import az from "../../../messages/az.json";
import { StoreOpenStatus } from "./store-open-status";

const { open, closedToday, closedTomorrow, closedOn, closedHint, days } = az.Pdp.contact;
const labels = { open, closedToday, closedTomorrow, closedOn, closedHint, days };
const status = (hours = "Mo-Sa 10:00-20:00") => (
  <StoreOpenStatus openingHours={hours} labels={labels} />
);

describe("StoreOpenStatus", () => {
  afterEach(() => vi.useRealTimers());

  it("keeps the space on the server without claiming a state (#436)", () => {
    const html = renderToString(status());
    expect(html).toContain("data-text=");
    const text = html.replace(/<[^>]*>/g, "");
    expect(text).toBe("");
  });

  it("names the opening day in Azerbaijani, not in the browser's fallback", () => {
    // Saturday 2026-12-19, 22:00 in Baku.
    vi.useFakeTimers({ now: new Date("2026-12-19T18:00:00Z") });
    render(status());
    expect(screen.getByText(/Açılır: bazar ertəsi, 10:00/)).toBeInTheDocument();
  });

  it("renders nothing when the hours cannot be read", () => {
    expect(renderToString(status("zəng edin"))).toBe("");
  });
});
