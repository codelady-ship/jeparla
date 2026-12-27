import { Info, Shapes } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { MetalMaterial, SellerKind } from "@/types/api";

/**
 * What a store sells (#128), told plainly so a buyer never mistakes bijouterie for gold or
 * silver. Deliberately neutral: a secondary badge and an info note in the store's own colours,
 * no warning colour and no "not verified" wording, because selling bijouterie honestly is a
 * normal business, not a risk. `metals` (#592) names the store's metals instead of "bijouterie". A precious-jewelry store shows nothing extra.
 */
type Props = { kind: SellerKind; metals?: MetalMaterial[] };

export function StoreKindBadge({ kind, metals = [] }: Props) {
  const t = useTranslations("Stores.kind");
  const tp = useTranslations("Product.metalLabel");
  if (kind === "PRECIOUS") return null;
  return (
    <Badge variant="secondary">
      <Shapes aria-hidden />
      {metals.length > 0 ? metals.map((m) => tp(m)).join(", ") : t(`${kind}.badge`)}
    </Badge>
  );
}

/** The one-sentence explanation under the store's description on its page. */
export function StoreKindNote({ kind, metals = [] }: Props) {
  const t = useTranslations("Stores.kind");
  if (kind === "PRECIOUS") return null;
  return (
    <p className="flex max-w-xl items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm leading-relaxed">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
      <span>{metals.length > 0 ? t("metalsNote") : t(`${kind}.note`)}</span>
    </p>
  );
}
