import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AmbientVideo } from "@/components/media/ambient-video";
import { WORN_VIDEO } from "@/components/media/stock-media";
import { ProductGrid } from "@/components/product/product-grid";
import { Reveal } from "@/components/motion/reveal";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { revealStep } from "@/lib/motion/reveal-step";
import { GHOST_PILL } from "./pills";

/**
 * New arrivals as a 50/50 split: four pieces on one side, a full-height loop of worn
 * jewellery on the other (stock video, decorative; see the note).
 */
export async function NewArrivals() {
  const [t, tv, page] = await Promise.all([
    getTranslations("Home"),
    getTranslations("Home.video"),
    api.listProducts({ sort: "newest", size: 4 }),
  ]);
  if (page.content.length === 0) return null;
  return (
    <section
      aria-labelledby="new-arrivals"
      className="home-wrap home-pad grid gap-10 lg:grid-cols-2 lg:gap-16"
    >
      <Reveal from="left" stagger className="flex flex-col justify-center">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4" {...revealStep(0)}>
          <h2 id="new-arrivals" className="home-head text-3xl sm:text-5xl">
            {t("newArrivals")}
          </h2>
          <Link href="/products?sort=newest" className={GHOST_PILL}>
            {t("seeAll")}
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
        {/* The pieces come in one after another, after the heading. */}
        <ProductGrid
          products={page.content}
          belowFold
          revealItems
          className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6"
        />
      </Reveal>
      <Reveal as="figure" from="right" index={1} className="flex flex-col">
        <div className="video-panel reveal-frame relative isolate aspect-[4/5] overflow-hidden rounded-xl bg-muted lg:aspect-auto lg:min-h-[40rem] lg:flex-1">
          <AmbientVideo
            {...WORN_VIDEO}
            desktopQuery="(min-width: 64rem)"
            controls={{ pause: tv("pause"), play: tv("play") }}
          />
        </div>
        <figcaption className="mt-2 text-xs text-muted-foreground">{t("decorNote")}</figcaption>
      </Reveal>
    </section>
  );
}
