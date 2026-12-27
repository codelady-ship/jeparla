import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import az from "../../../messages/az.json";
import { METAL_MATERIALS } from "@/types/api";
import { FashionBadge, fashionLabel, fashionLabels } from "./fashion-badge";

it("marks bijouterie and never a precious piece", () => {
  const { container, rerender } = render(
    <FashionBadge product={{ materialKind: "FASHION" }} label="Bijuteriya" />,
  );
  expect(screen.getByText("Bijuteriya")).toBeVisible();
  rerender(<FashionBadge product={{ materialKind: "PRECIOUS" }} label="Bijuteriya" />);
  expect(container).toBeEmptyDOMElement();
});

it("names the metal only when the API asks for it (#592)", () => {
  const texts = fashionLabels((key) =>
    key === "fashionBadge"
      ? az.Product.fashionBadge
      : az.Product.metalLabel[key.replace("metalLabel.", "") as keyof typeof az.Product.metalLabel],
  );
  const label = (p: Parameters<typeof fashionLabel>[0]) => fashionLabel(p, (key) => texts[key]);
  for (const material of METAL_MATERIALS) {
    expect(label({ material, materialLabel: true })).toBe(az.Product.metalLabel[material]);
    expect(label({ material })).toBe(az.Product.fashionBadge);
  }
  expect(label({ material: "OTHER", materialLabel: true })).toBe(az.Product.fashionBadge);
});
