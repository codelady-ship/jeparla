import { suggestAudience } from "@/lib/merchant/audience";
import type { Category, FashionMaterial, Fineness } from "@/types/api";
import { FASHION_MATERIALS, type SellerKind } from "@/types/merchant";
import type { ChatOptions } from "./understand";

/** What the chat may name, with labels in the language of the reader. */
export function chatOptions(
  sellerKind: SellerKind,
  categories: Category[],
  finenesses: Fineness[],
  locale: "az" | "en" | "ru",
  materialName: (m: FashionMaterial) => string,
): ChatOptions {
  // Leaf categories only, as in the product form.
  const parents = new Set(categories.map((c) => c.parentId).filter((v) => v !== null));
  return {
    sellerKind,
    categories: categories
      .filter((c) => !parents.has(c.id))
      .map((c) => ({
        value: c.slug,
        label: c.name[locale],
        audience: suggestAudience(c.id, categories),
      })),
    finenesses: finenesses.map((f) => ({
      value: String(f.id),
      label: f.label,
      metal: f.metal,
      fineness: f.value,
    })),
    materials: FASHION_MATERIALS.map((m) => ({ value: m, label: materialName(m) })),
  };
}
