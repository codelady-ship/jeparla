import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { STORES } from "@/lib/api/mock/fixtures";
import type { SellerKind } from "@/types/api";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { StoreCard } from "./store-card";
import { StoreKindBadge, StoreKindNote } from "./store-kind";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, ...rest }: ComponentProps<"a">) => <a href={String(href)} {...rest} />,
}));

const messages = { az, en, ru };

function renderIn(ui: React.ReactNode, locale: "az" | "en" | "ru" = "az") {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="Asia/Baku">
      {ui}
    </NextIntlClientProvider>,
  );
}

const both = (kind: SellerKind) => (
  <>
    <StoreKindBadge kind={kind} />
    <StoreKindNote kind={kind} />
  </>
);

describe("what a store sells (#128)", () => {
  it("adds nothing for a precious-jewelry store", () => {
    const { container } = renderIn(both("PRECIOUS"));
    expect(container).toBeEmptyDOMElement();
  });

  it("names the metals of a precious-jewelry store (#741)", () => {
    renderIn(<StoreKindBadge kind="PRECIOUS" metals={["GOLD", "SILVER"]} />);
    expect(screen.getByText("Zərgərlik, Qızıl, Gümüş")).toBeInTheDocument();
    renderIn(<StoreKindBadge kind="PRECIOUS" metals={[]} />, "en");
    expect(screen.getByText("Jewelry")).toBeInTheDocument();
  });

  it("tells the buyer a bijouterie store does not sell precious metal", () => {
    renderIn(both("FASHION"));
    expect(screen.getByText(az.Stores.kind.FASHION.badge)).toBeInTheDocument();
    expect(screen.getByText(az.Stores.kind.FASHION.note)).toBeInTheDocument();
    expect(az.Stores.kind.FASHION.note).toMatch(/qiymətli metaldan deyil/);
  });

  it("says a mixed store sells both and how to tell the pieces apart", () => {
    renderIn(both("MIXED"));
    expect(screen.getByText(az.Stores.kind.MIXED.badge)).toBeInTheDocument();
    expect(screen.getByText(az.Stores.kind.MIXED.note)).toBeInTheDocument();
  });

  it("names the materials instead of bijouterie (#639)", () => {
    for (const locale of ["az", "en", "ru"] as const) {
      const { materialBadge } = messages[locale].Product;
      const named = `${materialBadge.STAINLESS_STEEL}, ${materialBadge.BEADS}`;
      const { container, unmount } = renderIn(
        <StoreKindBadge kind="FASHION" materials={["STAINLESS_STEEL", "BEADS"]} />,
        locale,
      );
      expect(screen.getByText(named)).toBeInTheDocument();
      expect(container.textContent).not.toMatch(/bijuter|bijou|fashion|бижутер/i);
      unmount();
    }
  });

  it("keeps a long list short and says a mixed store sells jewelry too", () => {
    renderIn(<StoreKindBadge kind="MIXED" materials={["BEADS", "BRASS", "LEATHER", "GLASS"]} />);
    expect(screen.getByText("Zərgərlik, Muncuq, Latun, Dəri +1")).toBeInTheDocument();
  });

  it("never sounds like a warning about the store", () => {
    // Honest bijouterie is a normal business: no doubt, fake or risk wording in any language.
    const doubt =
      /saxta|fake|подделк|risk|şübhə|suspicious|подозр|yoxlanılmayıb|not verified|не провер/i;
    for (const locale of ["az", "en", "ru"] as const) {
      for (const kind of ["FASHION", "MIXED"] as const) {
        const { badge, note } = messages[locale].Stores.kind[kind];
        expect(badge).not.toMatch(doubt);
        expect(note).not.toMatch(doubt);
      }
    }
  });

  it("uses the badge's neutral style, not a warning colour", () => {
    renderIn(<StoreKindBadge kind="FASHION" />);
    const badge = screen.getByText(az.Stores.kind.FASHION.badge);
    // The shared badge base carries aria-invalid:* error styles for form use;
    // only the classes that always apply decide the colour.
    const colourClasses = badge.className.split(/\s+/).filter((c) => !c.includes("aria-invalid:"));
    expect(colourClasses.join(" ")).not.toMatch(/destructive|red|amber|yellow|warning/);
  });

  it("is translated", () => {
    renderIn(both("FASHION"), "en");
    expect(screen.getByText(en.Stores.kind.FASHION.badge)).toBeInTheDocument();
    renderIn(both("MIXED"), "ru");
    expect(screen.getByText(ru.Stores.kind.MIXED.badge)).toBeInTheDocument();
  });

  it("shows on the store card of a mixed store and not on the others", () => {
    const mixed = STORES.find((s) => s.sellerKind === "MIXED")!;
    const precious = STORES.find((s) => s.sellerKind === "PRECIOUS")!;
    renderIn(<StoreCard store={mixed} />);
    expect(screen.getByText(az.Stores.kind.MIXED.badge)).toBeInTheDocument();
    renderIn(<StoreCard store={precious} />);
    expect(screen.getAllByText(az.Stores.kind.MIXED.badge)).toHaveLength(1);
  });
});
