import { Gem, Info, Shapes } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { FashionMaterial, MetalType, SellerKind } from "@/types/api";

/** More materials than this make the badge longer than a card. */
const NAMED = 3;

/**
 * What a store sells (#128), told plainly so a buyer never mistakes bijouterie for gold or silver: its materials (#639),
 * or the kind of the store while it lists none. Deliberately neutral: a secondary badge and an info note in the store's
 * own colours, no warning colour and no "not verified" wording, because selling bijouterie honestly is a normal
 * business, not a risk. A precious-jewelry store names its metals (#741).
 */
export function StoreKindBadge({
  kind,
  materials = [],
  metals,
}: {
  kind: SellerKind;
  materials?: FashionMaterial[];
  /** Of a precious-jewelry store; without it the store shows no badge. */
  metals?: MetalType[];
}) {
  const t = useTranslations("Stores.kind");
  const tp = useTranslations("Product.materialBadge");
  const tm = useTranslations("Product.metal");
  const precious = kind === "PRECIOUS";
  if (precious && !metals) return null;
  const all = precious ? metals!.map((m) => tm(m)) : materials.map((m) => tp(m));
  const more = all.length - NAMED;
  const named = all.slice(0, NAMED).join(", ");
  const label = more > 0 ? `${named} +${more}` : named;
  return (
    <Badge variant="secondary" className="h-auto max-w-full whitespace-normal">
      {precious ? <Gem aria-hidden /> : <Shapes aria-hidden />}
      <span className="wrap-anywhere">
        {!label
          ? t(`${kind}.badge`)
          : kind !== "FASHION"
            ? t("MIXED.materials", { materials: label })
            : label}
      </span>
    </Badge>
  );
}

/** The one-sentence explanation under the store's description on its page. */
export function StoreKindNote({ kind }: { kind: SellerKind }) {
  const t = useTranslations("Stores.kind");
  if (kind === "PRECIOUS") return null;
  return (
    <p className="flex max-w-xl items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm leading-relaxed">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
      <span>{t(`${kind}.note`)}</span>
    </p>
  );
}
