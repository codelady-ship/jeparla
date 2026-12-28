import { ImageIcon, Video } from "lucide-react";
import Image from "next/image";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { MaterialBadge, materialLabel } from "@/components/product/material-badge";
import { VideoSlide } from "@/components/pdp/video-slide";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { formatGrams, formatPrice } from "@/lib/money";
import { clipLength } from "@/lib/merchant/video";
import { gaps } from "@/lib/samples/catalog";
import type { SampleProduct } from "@/types/sample";

const SIZES = "(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw";

/**
 * A product of a sample page (#646). It has no page of its own and nothing to buy, save or compare. In the catalog the
 * card names its store and leads to the sample page.
 */
export function SampleProductCard({
  product: p,
  store,
}: {
  product: SampleProduct;
  /** In the catalog: the store the card belongs to and leads to. */
  store?: { slug: string; name: string };
}) {
  const t = useTranslations("Samples");
  const tp = useTranslations("Product");
  const tv = useTranslations("Pdp.video");
  const locale = useLocale();
  const format = useFormatter();
  const missing = gaps(p);
  const known = [
    p.metal && [tp(`metal.${p.metal}`), p.fineness].filter(Boolean).join(" "),
    p.material && tp(`material.${p.material}`),
    p.weightGrams && formatGrams(p.weightGrams, locale),
    p.size && t("size", { size: p.size }),
  ].filter(Boolean);
  const images = store ? p.images.slice(0, 1) : p.images;
  const video = store ? null : p.video;
  const slides = images.length + (video ? 1 : 0);
  const name = p.name[locale];

  return (
    <article className="group relative flex w-full min-w-0 flex-col">
      <div className="relative">
        <div
          className="flex aspect-[4/5] snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-lg bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          // More than one photo or a video scrolls sideways: the keyboard needs a way in.
          {...(slides > 1 && {
            tabIndex: 0,
            role: "group",
            "aria-label": t("photosOf", { name }),
          })}
        >
          {images.map((image, i) => (
            <div key={image.url} className="relative h-full w-full shrink-0 snap-start">
              <Image
                src={image.url}
                alt={i === 0 ? name : t("photo", { name, number: i + 1 })}
                fill
                sizes={SIZES}
                className="object-cover"
              />
            </div>
          ))}
          {video && (
            <div className="relative h-full w-full shrink-0 snap-start">
              <VideoSlide
                onCard
                video={{ ...video, length: clipLength(video.durationMs) }}
                poster={images[0]}
                sizes={SIZES}
                labels={{
                  badge: tv("badge"),
                  ai: tv("ai"),
                  play: tv("play", { name }),
                  label: tv("label", { name }),
                  position: "",
                  loading: tv("loading"),
                  fromPhotos: tv("fromPhotos"),
                }}
              />
            </div>
          )}
        </div>
        <div className="pointer-events-none absolute top-2 left-2 z-20 flex max-w-[calc(100%-1rem)] flex-col items-start gap-1">
          <Badge variant="secondary">{t("badge")}</Badge>
          {(p.metal || p.material) && <MaterialBadge product={p} label={materialLabel(p, tp)} />}
        </div>
        {slides > 1 && (
          <span
            aria-hidden
            className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-xs text-foreground tabular-nums"
          >
            <ImageIcon className="size-3.5" />
            {images.length}
            {video && <Video className="size-3.5" />}
          </span>
        )}
        {store && p.video && (
          <span className="absolute bottom-2 left-2 inline-flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm">
            <Video aria-hidden className="size-4" />
            <span className="sr-only">{tp("hasVideo")}</span>
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-1">
        {store && <p className="truncate text-xs text-muted-foreground">{store.name}</p>}
        <h3 className="line-clamp-2 font-sans text-sm leading-snug font-medium">
          {store ? (
            <Link
              href={`/stores/${store.slug}`}
              prefetch={false}
              className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
            >
              {name}
            </Link>
          ) : (
            name
          )}
        </h3>
        {known.length > 0 && <p className="text-xs text-muted-foreground">{known.join(" · ")}</p>}
        {!store && p.description[locale] && <p className="text-sm">{p.description[locale]}</p>}
        <div className="mt-auto flex flex-col gap-1 pt-1">
          {p.price && (
            <p className="font-semibold tabular-nums">{formatPrice(p.price.amount, locale)}</p>
          )}
          {p.price && p.postDate && (
            <p className="text-xs text-muted-foreground">
              {t("priceSource", {
                date: format.dateTime(new Date(`${p.postDate}T00:00:00Z`), {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  timeZone: "UTC",
                }),
              })}
            </p>
          )}
          {missing.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {t("askStore", { what: missing.map((g) => t(`gap.${g}`)).join(", ") })}
            </p>
          )}
          {store ? (
            <p className="text-xs text-muted-foreground">{t("notJoined")}</p>
          ) : (
            p.postUrl && (
              <a
                href={p.postUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("postOf", { name })}
                className="touch-target relative self-start link-underline text-xs font-medium"
              >
                {t("post")}
              </a>
            )
          )}
        </div>
      </div>
    </article>
  );
}
