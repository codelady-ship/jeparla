import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import { STORES } from "@/lib/api/mock/fixtures";
import { jewelryStore } from "@/lib/seo/json-ld";
import { StoreBranches } from "./store-branches";

const store = STORES[4];

describe("StoreBranches (#474)", () => {
  it("lists the main address and every branch with a number that can be used", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <StoreBranches store={store} />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector("summary")).toHaveTextContent("All addresses (3)");
    const [main, first, second] = screen.getAllByRole("listitem", { hidden: true });
    expect(main).toHaveTextContent("Manager: Nümunə Menecer");
    const link = (li: HTMLElement, name: RegExp) =>
      within(li).queryByRole("link", { name, hidden: true });
    expect(link(main, /^WhatsApp/)?.getAttribute("href")).toContain(store.whatsapp.slice(1));
    expect(link(first, /^Call/)).toHaveAttribute("href", "tel:+994500000021");
    expect(link(first, /^WhatsApp/)?.getAttribute("href")).toContain("wa.me/994500000021");
    // A number without WhatsApp gets no WhatsApp link.
    expect(second).toHaveTextContent("Branch 2");
    expect(link(second, /^Call/)).toHaveAttribute("href", "tel:+994500000022");
    expect(link(second, /^WhatsApp/)).toBeNull();
  });

  it("tells search engines the addresses, not the managers' names", () => {
    const ld = JSON.stringify(jewelryStore(store, "en"));
    expect(ld).toContain("Nümunə prospekti 34");
    expect(ld).not.toContain("Menecer");
  });
});
