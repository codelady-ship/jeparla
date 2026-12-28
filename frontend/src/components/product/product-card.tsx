import { ShieldCheck, Sparkles, Video } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { ViewTransition } from "react";
import { MaterialBadge, materialLabel } from "@/components/product/material-badge";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { isSample, sampleSlug, type CatalogItem, type SampleItem } from "@/lib/samples/item";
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

/** The same line of a prepared product (#646): only what is known of it. */
export function sampleSpecs(
  p: SampleItem["product"],
  locale: string,
  t: ReturnType<typeof useTranslations<"Product">>,
): string {
  return [
    p.metal && [t(`metal.${p.metal}`), p.fineness].filter(Boolean).join(" "),
    p.material && t(`material.${p.material}`),
    p.weightGrams && formatGrams(p.weightGrams, locale),
  ]
    .filter(Boolean)
    .join(" · ");
}

type Props = {
  /** A product, or one of a page prepared before its store joined (#646): the same card. */
  product: CatalogItem;
  /** Preload the image: only for cards in the first visible row (LCP). */
  preload?: boolean;
  /**
   * The image morphs into the product page's gallery on navigation. Off in the catalog
   * preview (#332): the same names in the preview and the streamed list would turn
   * React's reveal of the list into a shared-element view transition.
   */
  morph?: boolean;
};

export function ProductCard({ product: item, preload = false, morph = true }: Props) {
  const t = useTranslations("Product");
  const locale = useLocale();
  const prepared = isSample(item);
  const p = prepared ? item.product : item;
  const images = prepared
    ? item.product.images.map(({ url }) => ({ url, alt: item.product.name, aiGenerated: false }))
    : item.images;
  const [main, second] = images;
  const price = prepared ? item.product.price : item.priceFrom;
  const line = prepared ? sampleSpecs(item.product, locale, t) : specs(item, locale, t);
  const slug = prepared ? sampleSlug(item) : item.slug;
  const svg = (url: string) => url.endsWith(".svg");
  const image = (img: (typeof images)[number]) => (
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
            <ViewTransition
              name={`product-${prepared ? slug : item.id}`}
              share="morph"
              default="none"
            >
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
          {!prepared && isVerified(item.verification) && (
            <Badge variant="gold">
              <ShieldCheck aria-hidden />
              {t("verified")}
            </Badge>
          )}
          {/* A material the store has not named is not guessed. */}
          {(!prepared || p.metal || p.material) && (
            <MaterialBadge product={p} label={materialLabel(p, t)} />
          )}
          {SHOW_AI_IMAGE_LABEL && main?.aiGenerated && (
            <Badge variant="secondary">
              <Sparkles aria-hidden />
              {t("aiImage")}
            </Badge>
          )}
          {!prepared && item.stockStatus !== "IN_STOCK" && (
            <Badge variant="secondary">{t(`stock.${item.stockStatus}`)}</Badge>
          )}
        </div>
        {/* A card never plays or loads the video (#117): only this mark says there is one. */}
        {p.video && (
          <span className="absolute bottom-2 left-2 inline-flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm">
            <Video aria-hidden className="size-4" />
            <span className="sr-only">{t("hasVideo")}</span>
          </span>
        )}
        {/* Favourites and compare keep product numbers, which a prepared product has none of yet. */}
        {!prepared && (
          <ProductActions
            id={item.id}
            variantId={item.defaultVariantId}
            price={item.priceFrom}
            labels={{
              favoriteAdd: t("favoriteAdd"),
              favoriteRemove: t("favoriteRemove"),
              compareAdd: t("compareAdd"),
              compareRemove: t("compareRemove"),
              compareFull: t("compareFull"),
              compareOpen: t("compareOpen"),
            }}
          />
        )}
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-1">
        <p className="truncate text-xs text-muted-foreground">{item.store.name}</p>
        <h3 className="line-clamp-2 font-sans text-sm leading-snug font-medium">
          {/* The overlay makes the whole card clickable; the action buttons sit above it. */}
          <Link
            href={(prepared && item.href) || `/products/${slug}`}
            // No viewport prefetch: a grid of cards would fetch every product page while
            // the catalog is still loading (#160). Navigation fetches on click.
            prefetch={false}
            className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
          >
            {p.name[locale]}
          </Link>
        </h3>
        {line && <p className="text-xs text-muted-foreground">{line}</p>}
        <p className="mt-auto pt-1 font-semibold tabular-nums">
          {price ? formatPrice(price.amount, locale) : t("askPrice")}
        </p>
      </div>
    </article>
  );
}
