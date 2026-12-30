import { describe, expect, it } from "vitest";
import { FASHION_MATERIALS, type MaterialGroup } from "@/types/merchant";
import { METALS } from "./filters";
import { MATERIAL_SLUGS, materialPage, materialPagesWithProducts } from "./material-pages";

describe("material pages (#640)", () => {
  it("gives every metal and material but 'other' its own plain address", () => {
    const slugs = Object.values(MATERIAL_SLUGS);
    expect(Object.keys(MATERIAL_SLUGS).sort()).toEqual(
      [...METALS, ...FASHION_MATERIALS.filter((m) => m !== "OTHER")].sort(),
    );
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it("never takes a plated piece for gold", () => {
    expect(materialPage("qizil")).toMatchObject({ metal: "GOLD", group: "PRECIOUS" });
    expect(materialPage("qizil-suyu")).toMatchObject({
      material: "GOLD_PLATED",
      group: "PLATED" satisfies MaterialGroup,
    });
    expect(materialPage("yoxdur")).toBeUndefined();
  });

  it("lists only pages with products", () => {
    const pages = materialPagesWithProducts([
      { metal: null, material: "PEARL", productCount: 2 },
      { metal: null, material: "GLASS", productCount: 0 },
      { metal: null, material: "OTHER", productCount: 4 },
      { metal: "SILVER", material: null, productCount: 1 },
    ]);
    expect(pages.map((p) => p.slug)).toEqual(["gumus", "mirvari"]);
  });
});
