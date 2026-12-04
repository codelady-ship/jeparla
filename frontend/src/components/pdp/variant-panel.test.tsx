import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import { VariantPanel, type VariantView } from "./variant-panel";

const variant: VariantView = {
  id: 10,
  label: "585 · 2,4 q",
  price: "890,00 ₼",
  sku: "DEMO-1-1",
  stock: "Var",
  inStock: true,
  updatedIso: "2026-12-01T10:00:00Z",
  updated: "1 dekabr",
  whatsapp: [{ question: "GENERAL", label: "Ümumi sual", href: "https://wa.me/994500000001" }],
  approx: {},
};

const labels = {
  choose: "Variant seçin",
  sku: "SKU",
  priceUpdated: "Qiymət yeniləndi",
  whatsapp: "WhatsApp ilə yaz",
  questionLegend: "Nə soruşursunuz?",
  status: { open: "Açıqdır", closedToday: "", closedTomorrow: "", closedOn: "" },
  metalLinkedNote: null,
  currency: null,
  actions: {
    favoriteAdd: "Seçilmişlərə əlavə et",
    favoriteRemove: "Seçilmişlərdən çıxar",
    compareAdd: "Müqayisə et",
    compareRemove: "Müqayisədən çıxar",
    compareFull: "Ən çox 4",
    compareOpen: "Müqayisəyə bax",
  },
};

const panel = (demo: { contactOff: string; note: string } | null) => (
  <NextIntlClientProvider locale="az" messages={{}}>
    <VariantPanel
      productId={1}
      storeSlug="numune-qizil-demo"
      priceFrom={{ amount: "890.00", currency: "AZN" }}
      openingHours="Mo-Sa 10:00-19:00"
      variants={[variant]}
      labels={{ ...labels, demo }}
    />
  </NextIntlClientProvider>
);

describe("VariantPanel contact", () => {
  it("links a real store's product to WhatsApp", () => {
    render(panel(null));
    expect(screen.getByRole("link", { name: "WhatsApp ilə yaz" })).toHaveAttribute(
      "href",
      "https://wa.me/994500000001",
    );
  });

  it("switches WhatsApp off with the reason for a demo store (#320)", () => {
    render(panel({ contactOff: "WhatsApp bağlıdır (nümunə)", note: "Bu nümunə mağazadır." }));
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "WhatsApp bağlıdır (nümunə)" })).toBeDisabled();
    expect(screen.getByText("Bu nümunə mağazadır.")).toBeInTheDocument();
    expect(screen.queryByText("Açıqdır")).not.toBeInTheDocument();
  });
});
