import { Store as StoreIcon, Truck } from "lucide-react";
import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { AiImageBadge } from "@/components/product/ai-image-badge";
import { MaterialBadge, materialLabel } from "@/components/product/material-badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { formatPrice } from "@/lib/money";
import type { ProductSummary } from "@/types/api";
import { cn } from "cn";

/** Rows next to the price; the whole list is the section at `#other-stores`. */
export const OTHER_STORES_ROWS = 3;

/**
 * Similar pieces in other stores, under the price (#405): photo, store, price and whether the
 * store says it delivers. Never "the same product", and no delivery date.
 */
export async function OtherStores({ products }: { products: ProductSummary[] }) {
  if (products.length === 0) return null;
  const rows = products.slice(0, OTHER_STORES_ROWS);
  const [t, tp, locale, stores] = await Promise.all([
    getTranslations("Pdp.otherStores"),
    getTranslations("Product"),
    getLocale(),
    Promise.all(rows.map((p) => api.getStore(p.store.slug).catch(() => null))),
  ]);
  return (
    <section aria-labelledby="other-stores-title" className="rounded-lg border p-4">
      <h2 id="other-stores-title" className="text-base font-semibold">
        {t("title")}
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">{t("note")}</p>
      <ul className="mt-3 divide-y">
        {rows.map((p, i) => {
          const delivers = stores[i]?.services?.includes("DELIVERY");
          const image = p.images[0];
          const Icon = delivers ? Truck : StoreIcon;
          return (
            <li key={p.id}>
              <Link
                href={`/products/${p.slug}`}
                prefetch={false}
                className="flex items-center gap-3 rounded-md py-3 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
                  {image && (
                    <Image
                      src={image.url}
                      alt=""
                      fill
                      sizes="64px"
                      unoptimized={image.url.endsWith(".svg")}
                      className="object-cover"
                    />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                  <span className="line-clamp-2 font-medium wrap-anywhere">{p.name[locale]}</span>
                  <span className="wrap-anywhere text-muted-foreground">{p.store.name}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Icon aria-hidden className="size-3.5 shrink-0" />
                    {delivers ? t("delivery") : t("askDelivery")}
                  </span>
                  <MaterialBadge product={p} label={materialLabel(p, tp)} />
                  <AiImageBadge image={image} label={tp("aiImage")} />
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {formatPrice(p.priceFrom.amount, locale)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {products.length > rows.length && (
        <a
          href="#other-stores"
          className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-11 w-full")}
        >
          {t("all")}
        </a>
      )}
    </section>
  );
}
