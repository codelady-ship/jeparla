import { Shapes } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ProductSummary } from "@/types/api";

/**
 * "Bijuteriya" on a piece that is not precious metal (#128). Dark in both themes, so it stands out on a
 * light photo and is never taken for the gold "verified" mark (primary is gold in the dark theme).
 * Nothing for precious pieces.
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
