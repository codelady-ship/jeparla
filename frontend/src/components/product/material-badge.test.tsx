import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { describe, expect, it } from "vitest";
import { FASHION_MATERIALS } from "@/types/merchant";
import type { FashionMaterial } from "@/types/api";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { labelsOf, MaterialBadge, materialLabel, type Made } from "./material-badge";

const messages = { az, en, ru };
const piece = (p: Partial<Made>): Made => ({ material: null, metal: null, fineness: null, ...p });

function View({ product }: { product: Made }) {
  const t = useTranslations("Product");
  return <MaterialBadge product={product} label={materialLabel(product, t)} />;
}
const show = (product: Made) =>
  render(
    <NextIntlClientProvider locale="az" messages={az}>
      <View product={product} />
    </NextIntlClientProvider>,
  );

describe("material badge (#639)", () => {
  it("names the material, and the metal with its fineness", () => {
    show(piece({ material: "STAINLESS_STEEL" }));
    show(piece({ material: "BEADS" }));
    show(piece({ metal: "GOLD", fineness: 585 }));
    show(piece({ metal: "SILVER", fineness: 925 }));
    for (const label of ["Polad", "Muncuq", "Qızıl 585", "Gümüş 925"])
      expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("calls only an unnamed material bijouterie", () => {
    const { rerender } = show(piece({ material: "OTHER" }));
    expect(screen.getByText("Bijuteriya")).toBeInTheDocument();
    rerender(
      <NextIntlClientProvider locale="az" messages={az}>
        <View product={piece({})} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Bijuteriya")).toBeInTheDocument();
  });

  it.each(["az", "en", "ru"] as const)("has every material in %s and never hides plating", (l) => {
    const labels = messages[l].Product;
    const t = labelsOf(labels);
    for (const material of FASHION_MATERIALS as readonly FashionMaterial[])
      expect(materialLabel(piece({ material }), t), material).toBeTruthy();
    for (const [material, metal] of [
      ["GOLD_PLATED", "GOLD"],
      ["ROSE_GOLD_PLATED", "GOLD"],
      ["SILVER_PLATED", "SILVER"],
    ] as const) {
      const label = materialLabel(piece({ material }), t);
      expect(label).not.toBe(labels.metal[metal]);
      expect(label).toMatch(/örtüklü|plated|покрытием|позолота/i);
    }
  });
});
