"use client";

import { MessageCircle, ShoppingBag, Store, TrendingDown, TrendingUp, X } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect } from "react";
import { AiImageBadge } from "@/components/product/ai-image-badge";
import { MaterialBadge, materialLabel } from "@/components/product/material-badge";
import { SavedEmpty, SavedError, SavedGone } from "@/components/saved/saved-empty";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SITE_URL } from "@/i18n/alternates";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { clearCart, dropFromCart, removeFromCart } from "@/lib/cart/cart";
import { syncCart } from "@/lib/cart/sync";
import { cart } from "@/lib/cart/list";
import { cartMessage, groupByStore } from "@/lib/cart/message";
import { sendContactClick } from "@/lib/contact-click";
import { formatPrice } from "@/lib/money";
import { referralSourceFor } from "@/lib/referral";
import { priceChange, type SavedPrice } from "@/lib/saved-prices";
import { useFetchIds } from "@/lib/use-fetch-ids";
import { useSavedIds } from "@/lib/use-saved";
import { whatsappLink } from "@/lib/whatsapp";
import type { ProductSummary } from "@/types/api";
import { cn } from "cn";
import { useCartPrices, useStoreWhatsapp } from "./use-cart-data";

const LOST = { idOf: (p: ProductSummary) => p.id, drop: dropFromCart };

/**
 * The cart (#359), grouped by store, newest first. Each item shows its price now and when it
 * was added; each store gets one button that opens its WhatsApp with the list prefilled.
 * Nothing is paid or reserved here (the page says so above the list).
 */
export function CartView() {
  const t = useTranslations("Cart");
  const ts = useTranslations("Saved");
  useEffect(() => {
    void syncCart();
  }, []);
  const ids = useSavedIds(cart);
  const newestFirst = [...ids].reverse();
  const state = useFetchIds<ProductSummary>("/api/saved", newestFirst, LOST);
  const prices = useCartPrices();
  // Items removed meanwhile disappear at once, without waiting for a refetch.
  const products = state.status === "done" ? state.data.filter((p) => ids.includes(p.id)) : [];
  const groups = groupByStore(products);
  const numbers = useStoreWhatsapp(groups.map((g) => g.store.slug));

  if (state.status === "loading")
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <span className="sr-only">{ts("loading")}</span>
        <Skeleton className="h-56 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  if (state.status === "error")
    return <SavedError text={ts("error")} retry={state.retry} label={ts("retry")} />;
  const gone = state.gone > 0 && <SavedGone text={ts("gone", { count: state.gone })} />;
  if (products.length === 0)
    return (
      <div className="flex flex-col gap-6">
        {gone}
        <SavedEmpty
          icon={ShoppingBag}
          title={t("emptyTitle")}
          text={t("emptyText")}
          cta={ts("browse")}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      {gone}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {t("count", { count: products.length, stores: groups.length })}
        </p>
        <Button type="button" variant="ghost" size="sm" onClick={clearCart}>
          {t("clearAll")}
        </Button>
      </div>
      <ul className="flex flex-col gap-6">
        {groups.map((g) => (
          <li key={g.store.id}>
            <StoreGroup
              store={g.store}
              items={g.items}
              prices={prices}
              whatsapp={numbers === undefined ? undefined : (numbers[g.store.slug] ?? "")}
            />
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t("deviceNote")}</p>
    </div>
  );
}

function StoreGroup({
  store,
  items,
  prices,
  whatsapp,
}: {
  store: ProductSummary["store"];
  items: ProductSummary[];
  prices: Record<string, SavedPrice>;
  /** Undefined while loading; empty when the store has no number. */
  whatsapp: string | undefined;
}) {
  const t = useTranslations("Cart");
  const locale = useLocale() as Locale;
  const headingId = `cart-store-${store.id}`;
  const message = cartMessage({
    intro: t("message.intro", { store: store.name }),
    lines: items.map((p) =>
      t("message.line", {
        name: p.name[locale],
        price: formatPrice(p.priceFrom.amount, locale),
        url: `${SITE_URL}/${locale}/products/${p.slug}`,
      }),
    ),
    more: (count) => t("message.more", { count }),
    outro: t("message.outro"),
  });
  const send = cn(buttonVariants({ variant: "gold", size: "lg" }), "h-11 w-full sm:w-auto");

  return (
    <section aria-labelledby={headingId} className="rounded-lg border bg-card">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b px-4 py-3 sm:px-5">
        <h2 id={headingId} className="text-xl">
          <Link href={`/stores/${store.slug}`} prefetch={false} className="link-underline">
            {store.name}
          </Link>
        </h2>
        <p className="text-sm text-muted-foreground">
          {store.city}
          {store.city && " · "}
          {t("storeCount", { count: items.length })}
        </p>
      </header>
      <ul className="divide-y">
        {items.map((p) => (
          <li key={p.id}>
            <CartItem product={p} saved={prices[p.id]} />
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 border-t px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        {whatsapp === undefined ? (
          <Button type="button" variant="gold" size="lg" disabled className="h-11 w-full sm:w-auto">
            <MessageCircle aria-hidden />
            {t("send")}
          </Button>
        ) : whatsapp ? (
          <a
            href={whatsappLink(whatsapp, message)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("sendLabel", { store: store.name })}
            className={send}
            onClick={() => {
              const ref = referralSourceFor(store.slug);
              for (const p of items)
                sendContactClick({ productId: p.id, question: "GENERAL", ref });
            }}
          >
            <MessageCircle aria-hidden />
            {t("send")}
          </a>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Store aria-hidden className="size-4 shrink-0" />
            {t("noWhatsapp")}
          </p>
        )}
        {whatsapp !== "" && <p className="text-xs text-muted-foreground">{t("sendNote")}</p>}
      </div>
    </section>
  );
}

function CartItem({ product: p, saved }: { product: ProductSummary; saved?: SavedPrice }) {
  const t = useTranslations("Cart");
  const tp = useTranslations("Saved");
  const tpr = useTranslations("Product");
  const locale = useLocale() as Locale;
  const image = p.images[0];
  const change = priceChange(saved, p.priceFrom);
  const Icon = change?.direction === "up" ? TrendingUp : TrendingDown;

  return (
    <div className="flex gap-4 px-4 py-4 sm:px-5">
      <Link
        href={`/products/${p.slug}`}
        prefetch={false}
        tabIndex={-1}
        aria-hidden
        className="relative aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-md bg-muted sm:w-20"
      >
        {image && (
          <Image
            src={image.url}
            alt=""
            fill
            sizes="80px"
            unoptimized={image.url.endsWith(".svg")}
            className="object-cover"
          />
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/products/${p.slug}`}
            prefetch={false}
            className="line-clamp-2 link-underline text-sm font-medium"
          >
            {p.name[locale]}
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="-mt-1 -mr-2 shrink-0 pointer-coarse:size-11"
            aria-label={t("removeItem", { name: p.name[locale] })}
            onClick={() => removeFromCart(p.id)}
          >
            <X aria-hidden />
          </Button>
        </div>
        <p className="font-semibold tabular-nums">
          <span className="sr-only">{t("now", { price: "" })}</span>
          {formatPrice(p.priceFrom.amount, locale)}
        </p>
        {saved && change && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums">
            <span className="text-muted-foreground">
              {t("added", { price: formatPrice(saved.amount, locale) })}
            </span>
            <span className="inline-flex items-center gap-1 font-medium">
              <Icon aria-hidden className="size-4 text-gold-text" />
              {t(change.direction, { difference: formatPrice(change.difference, locale) })}
            </span>
          </p>
        )}
        {change && (
          <p className="text-xs text-muted-foreground">
            {tp(`priceChanges.reason.${p.pricingMode}`)}
          </p>
        )}
        <MaterialBadge product={p} label={materialLabel(p, tpr)} />
        <AiImageBadge image={image} label={tpr("aiImage")} />
        {p.stockStatus !== "IN_STOCK" && (
          <Badge variant="secondary" className="self-start">
            {tpr(`stock.${p.stockStatus}`)}
          </Badge>
        )}
      </div>
    </div>
  );
}
