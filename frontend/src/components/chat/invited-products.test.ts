import { expect, it } from "vitest";
import { emptyChat, missingFields, step } from "@/lib/merchant/chat/machine";
import { TEST_OPTIONS } from "@/lib/merchant/chat/test-options";
import type { SellerKind } from "@/types/api";
import type { InvitedProduct } from "@/types/sample";
import { missingOf } from "./invited-products";

const METAL = { GOLD: "Qızıl", SILVER: "Gümüş", PLATINUM: "Platin", PALLADIUM: "Palladium" };

/** As `SampleTakeOver.text` hands a product over. */
const handed = (p: InvitedProduct, description: string) =>
  [
    p.name.az,
    // The link has null for a category with others under it, the text has its address.
    `Kateqoriya: ${p.categorySlug ?? "boyunbagilar"}`,
    p.material && `Material: ${TEST_OPTIONS.materials.find((m) => m.value === p.material)!.label}`,
    p.metal && `Metal: ${METAL[p.metal]}${p.fineness ? ` ${p.fineness}` : ""}`,
    p.weightGrams && `Çəki: ${p.weightGrams} q`,
    p.price && `Qiymət: ${p.price.amount} AZN`,
    p.size && `Ölçü: ${p.size}`,
    description,
  ]
    .filter(Boolean)
    .join("\n");

it("names the same missing values before and after the take-over (#737)", () => {
  const category = TEST_OPTIONS.categories[0].value;
  const rows: [SellerKind, Partial<InvitedProduct>, string][] = [
    ["PRECIOUS", { categorySlug: category, metal: "GOLD", weightGrams: "2.73" }, ""],
    ["PRECIOUS", { metal: "GOLD", fineness: 585, price: { amount: "180", currency: "AZN" } }, ""],
    ["PRECIOUS", { categorySlug: category }, ""],
    [
      "PRECIOUS",
      { categorySlug: category, metal: "SILVER", fineness: 925, size: "17.5" },
      "Qızılla radirovka olunub.",
    ],
    ["PRECIOUS", { categorySlug: category, metal: "GOLD" }, "Alyans 750 əyardır."],
    ["MIXED", { categorySlug: category, material: "OTHER" }, ""],
    ["MIXED", { categorySlug: category, material: "GOLD_PLATED" }, "Qızıl kimi parlayır."],
    ["FASHION", { categorySlug: category, material: "PEARL" }, ""],
  ];
  for (const [sellerKind, values, description] of rows) {
    const product: InvitedProduct = {
      ref: "01",
      name: { az: "Tac kulonlu sep", en: "", ru: "" },
      categorySlug: null,
      metal: null,
      material: null,
      fineness: null,
      weightGrams: null,
      size: null,
      price: null,
      image: null,
      ownPhoto: false,
      ...values,
    };
    const options = { ...TEST_OPTIONS, sellerKind };
    let n = 0;
    const text = handed(product, description);
    const { items } = step(
      emptyChat(),
      {
        type: "start",
        name: "Test",
        restore: [{ key: "d1", draftId: 1, text, name: product.name.az, noPhoto: true }],
      },
      { options, now: () => "2026-12-31T10:00:00.000Z", newId: () => String(++n) },
    );
    expect(missingFields(items[0], options), text).toEqual(missingOf(product, sellerKind));
    expect(items[0].values.material, text).toBe(product.material ?? "");
  }
});
