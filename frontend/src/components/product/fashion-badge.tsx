import { Shapes } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { METAL_MATERIALS, type MetalMaterial, type ProductSummary } from "@/types/api";

type LabelKey = "fashionBadge" | `metalLabel.${MetalMaterial}`;
/** The texts of fashionLabel, for a component that gets its labels as a prop. */
export type FashionLabels = Record<LabelKey, string>;

const isMetal = (m: string | null): m is MetalMaterial =>
  METAL_MATERIALS.some((metal) => metal === m);

/** "Bijuteriya", or the metal itself when the API asks for it (#592). `t` reads the Product messages. */
export function fashionLabel(
  p: Pick<ProductSummary, "material" | "materialLabel">,
  t: (key: LabelKey) => string,
): string {
  return p.materialLabel && isMetal(p.material) ? t(`metalLabel.${p.material}`) : t("fashionBadge");
}

export function fashionLabels(t: (key: LabelKey) => string): FashionLabels {
  const keys: LabelKey[] = [
    "fashionBadge",
    ...METAL_MATERIALS.map((m) => `metalLabel.${m}` as const),
  ];
  return Object.fromEntries(keys.map((key) => [key, t(key)])) as FashionLabels;
}

/**
 * "Bijuteriya" (or its metal, see fashionLabel) on a piece that is not precious metal (#128). Dark in both
 * themes, so it stands out on a light photo and is never taken for the gold "verified" mark (primary is gold
 * in the dark theme). Nothing for precious pieces.
 */
export function FashionBadge({
  product,
  label,
}: {
  product: Pick<ProductSummary, "materialKind">;
  label: string;
}) {
  if (product.materialKind !== "FASHION") return null;
  return (
    <Badge className="self-start dark:border-input dark:bg-secondary dark:text-secondary-foreground">
      <Shapes aria-hidden />
      {label}
    </Badge>
  );
}
