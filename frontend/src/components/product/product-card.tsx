import { ShieldCheck, Sparkles, Video } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { ViewTransition } from "react";
import { MaterialBadge, materialLabel } from "@/components/product/material-badge";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import type { ProductSummary, Verification } from "@/types/api";
import { ProductActions } from "./product-actions";
import { formatPrice, formatGrams } from "@/lib/money";
import { SHOW_AI_IMAGE_LABEL } from "@/lib/ai-label";

export const CARD_SIZES = "(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw";

/** Shown as "Jeparla Verified" only when both the seller and the documents passed. */
export function isVerified(v: Verification) {
  return v.seller === "VERIFIED" && v.documents === "VERIFIED";
}

/**
 * One line under the name: metal, fineness and weight for precious jewelry; the material (and the
 * weight when the seller gave it) for bijouterie (#128), which has no metal or fineness.
 */
export function specs(
  p: Pick<ProductSummary, "materialKind" | "material" | "metal" | "fineness" | "weightGrams">,
  locale: string,
  t: ReturnType<typeof useTranslations<"Product">>,
): string {
  const weight = p.weightGrams ? formatGrams(p.weightGrams, locale) : null;
  if (p.materialKind === "FASHION" || !p.metal) {
    const material = t(`material.${p.material ?? "OTHER"}`);
    return weight ? t("fashionSpecsWeight", { material, weight }) : t("fashionSpecs", { material });
  }
  return t("specs", {
    metal: t(`metal.${p.metal}`),
    fineness: p.fineness ?? "",
    weight: weight ?? "",
  });
}

type Props = {
  product: ProductSummary;
  /** Preload the image: only for cards in the first visible row (LCP). */
  preload?: boolean;
  /**
   * The image morphs into the product page's gallery on navigation. Off in the catalog
   * preview (#332): the same names in the preview and the streamed list would turn
   * React's reveal of the list into a shared-element view transition.
   */
  morph?: boolean;
};

export function ProductCard({ product: p, preload = false, morph = true }: Props) {
  const t = useTranslations("Product");
  const locale = useLocale();
  const [main, second] = p.images;
  const svg = (url: string) => url.endsWith(".svg");
  const image = (img: (typeof p.images)[number]) => (
    <Image
      src={img.url}
      alt={img.alt[locale]}
      fill
      sizes={CARD_SIZES}
      preload={preload}
      fetchPriority={preload ? "high" : undefined}
      unoptimized={svg(img.url)}
      className="img-zoom object-cover"
    />
  );

  return (
    <article className="group relative flex w-full min-w-0 flex-col">
      <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-muted">
        {main &&
          (morph ? (
            <ViewTransition name={`product-${p.id}`} share="morph" default="none">
              {image(main)}
            </ViewTransition>
          ) : (
            image(main)
          ))}
        {second && (
          <Image
            src={second.url}
            alt=""
            fill
            sizes={CARD_SIZES}
            unoptimized={svg(second.url)}
            className="img-swap object-cover"
          />
        )}
        <div className="absolute top-2 left-2 flex max-w-[calc(100%-4rem)] flex-col items-start gap-1">
          {isVerified(p.verification) && (
            <Badge variant="gold">
              <ShieldCheck aria-hidden />
              {t("verified")}
            </Badge>
          )}
          <MaterialBadge product={p} label={materialLabel(p, t)} />
          {SHOW_AI_IMAGE_LABEL && main?.aiGenerated && (
            <Badge variant="secondary">
              <Sparkles aria-hidden />
              {t("aiImage")}
            </Badge>
          )}
          {p.stockStatus !== "IN_STOCK" && (
            <Badge variant="secondary">{t(`stock.${p.stockStatus}`)}</Badge>
          )}
        </div>
        {/* A card never plays or loads the video (#117): only this mark says there is one. */}
        {p.video && (
          <span className="absolute bottom-2 left-2 inline-flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm">
            <Video aria-hidden className="size-4" />
            <span className="sr-only">{t("hasVideo")}</span>
          </span>
        )}
        <ProductActions
          id={p.id}
          variantId={p.defaultVariantId}
          price={p.priceFrom}
          labels={{
            favoriteAdd: t("favoriteAdd"),
            favoriteRemove: t("favoriteRemove"),
            compareAdd: t("compareAdd"),
            compareRemove: t("compareRemove"),
            compareFull: t("compareFull"),
            compareOpen: t("compareOpen"),
          }}
        />
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-1">
        <p className="truncate text-xs text-muted-foreground">{p.store.name}</p>
        <h3 className="line-clamp-2 font-sans text-sm leading-snug font-medium">
          {/* The overlay makes the whole card clickable; the action buttons sit above it. */}
          <Link
            href={`/products/${p.slug}`}
            // No viewport prefetch: a grid of cards would fetch every product page while
            // the catalog is still loading (#160). Navigation fetches on click.
            prefetch={false}
            className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
          >
            {p.name[locale]}
          </Link>
        </h3>
        <p className="text-xs text-muted-foreground">{specs(p, locale, t)}</p>
        <p className="mt-auto pt-1 font-semibold tabular-nums">
          {formatPrice(p.priceFrom.amount, locale)}
        </p>
      </div>
    </article>
  );
}
