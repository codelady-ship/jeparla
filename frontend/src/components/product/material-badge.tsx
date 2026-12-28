import { Gem, Shapes } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { FashionMaterial, MetalType, ProductSummary } from "@/types/api";

type LabelKey = `metal.${MetalType}` | `materialBadge.${FashionMaterial}`;
/** The texts of materialLabel, for a component that gets its labels as a prop. */
export type MaterialLabels = {
  metal: Record<MetalType, string>;
  materialBadge: Record<FashionMaterial, string>;
};
export type Made = Pick<ProductSummary, "material" | "metal" | "fineness">;

/**
 * What a piece is made of (#639): "Qızıl 585" for precious metal, "Polad" or "Muncuq" for the rest. Plating is always
 * said, and only an unnamed material is called bijouterie. `t` reads the Product messages.
 */
export function materialLabel(p: Made, t: (key: LabelKey) => string): string {
  if (p.metal) return [t(`metal.${p.metal}`), p.fineness].filter(Boolean).join(" ");
  return t(`materialBadge.${p.material ?? "OTHER"}`);
}

export const labelsOf =
  (labels: MaterialLabels) =>
  (key: LabelKey): string => {
    const [group, name] = key.split(".") as [keyof MaterialLabels, string];
    return (labels[group] as Record<string, string>)[name];
  };

/**
 * The material on a card, dark in both themes: it stands out on a light photo and is never taken for the gold
 * "verified" mark (primary is gold in the dark theme). A long name is cut to the card.
 */
export function MaterialBadge({ product, label }: { product: Pick<Made, "metal">; label: string }) {
  const Icon = product.metal ? Gem : Shapes;
  return (
    <Badge className="max-w-full self-start dark:border-input dark:bg-secondary dark:text-secondary-foreground">
      <Icon aria-hidden />
      <span className="truncate">{label}</span>
    </Badge>
  );
}
