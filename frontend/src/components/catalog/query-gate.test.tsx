import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryGate } from "./query-gate";

let query = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));

const ui = <QueryGate preview={<p>preview</p>} skeleton={<p>skeleton</p>} />;

describe("QueryGate (#332)", () => {
  it("shows the unfiltered preview, inert, when the address has no query", () => {
    query = "";
    render(ui);
    expect(screen.getByText("preview").parentElement).toHaveAttribute("inert");
    expect(screen.queryByText("skeleton")).toBeNull();
  });

  it("shows the skeleton when the address has a query", () => {
    query = "sort=price_asc";
    render(ui);
    expect(screen.getByText("skeleton")).toBeInTheDocument();
    expect(screen.queryByText("preview")).toBeNull();
  });
});
