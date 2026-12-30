import { AtSign, MapPin, Store as StoreIcon } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ContactLinks } from "@/components/pdp/contact-links";
import { Gallery } from "@/components/pdp/gallery";
import { sampleSpecs } from "@/components/product/product-card";
import { ProductGrid } from "@/components/product/product-grid";
import { ShareButton } from "@/components/share/share-button";
import { shareLabels } from "@/components/share/share-labels";
import { buttonVariants } from "@/components/ui/button";
import { SITE_URL } from "@/i18n/alternates";
import { OpeningHours } from "@/components/stores/opening-hours";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { clipLength } from "@/lib/merchant/video";
import { formatGrams, formatPrice } from "@/lib/money";
import { itemKey, sampleSlug, type SampleItem } from "@/lib/samples/catalog";
import { fromPost } from "@/lib/samples/item";
import { listCatalog } from "@/lib/samples/server";
import { CONTACT_QUESTIONS, whatsappLink, type ContactQuestion } from "@/lib/whatsapp";

/**
 * The page of a product prepared before its store joined (#646): photos, price, the WhatsApp questions and the known
 * facts where a joined store's product has them. There is no cart, favourite, comparison, price alert or check: those
 * need a product number and a seller who answers for it. No structured data either.
 */
export async function SampleProductPage({
  item,
  preview = false,
}: {
  item: SampleItem;
  /** In the admin panel, before the page is on the site. */
  preview?: boolean;
}) {
  const { store, product: p } = item;
  const [t, tp, tc, ts, format, locale, categories, share] = await Promise.all([
    getTranslations("Pdp"),
    getTranslations("Product"),
    getTranslations("Common"),
    getTranslations("Samples"),
    getFormatter(),
    getLocale(),
    api.listCategories(),
    shareLabels(),
  ]);
  const name = p.name[locale];
  const slug = sampleSlug(item);
  const url = `${SITE_URL}/${locale}/products/${slug}`;
  const category = categories.find((c) => c.slug === p.categorySlug);
  const parent = category?.parentId ? categories.find((c) => c.id === category.parentId) : null;
  const similar =
    category && !preview
      ? (await listCatalog({ category: category.slug, size: 5 }, categories)).content
          .filter((x) => itemKey(x) !== slug)
          .slice(0, 4)
      : [];

  const piece = ts("piece", {
    name: [name, sampleSpecs(p, locale, tp)].filter(Boolean).join(", "),
    url,
  });
  const message = (q: ContactQuestion) =>
    q === "GENERAL"
      ? ts("message", { product: piece })
      : t(`contact.messages.${q}`, { product: piece });
  // Without a price the buyer asks for it: that question is the chosen one.
  const questions = [
    ...(p.price ? [] : (["PRICE"] as const)),
    ...CONTACT_QUESTIONS.filter((q) => (q !== "SIZE" || p.size) && (q !== "PRICE" || p.price)),
  ];

  const facts: [string, ReactNode][] = [
    ...(p.metal ? [[t("facts.metal"), tp(`metal.${p.metal}`)] as [string, string]] : []),
    ...(p.fineness ? [[t("facts.fineness"), String(p.fineness)] as [string, string]] : []),
    ...(p.material
      ? [[t("facts.material"), tp(`material.${p.material}`)] as [string, string]]
      : []),
    ...(p.weightGrams
      ? [[t("facts.weight"), formatGrams(p.weightGrams, locale)] as [string, string]]
      : []),
    ...(p.size ? [[t("facts.size"), p.size] as [string, string]] : []),
    [t("facts.store"), store.name],
    ...(store.city ? [[t("facts.city"), store.city] as [string, string]] : []),
  ];

  return (
    <article className="container-page py-6 sm:py-10">
      <nav aria-label={t("breadcrumb")} className="mb-6 text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link href="/products" prefetch={false} className="hover:text-foreground">
              {t("catalog")}
            </Link>
          </li>
          {[parent, category].map(
            (c) =>
              c && (
                <li key={c.id} className="before:mr-1 before:content-['/']">
                  <Link
                    href={`/categories/${c.slug}`}
                    prefetch={false}
                    className="hover:text-foreground"
                  >
                    {c.name[locale]}
                  </Link>
                </li>
              ),
          )}
          <li
            aria-current="page"
            className="truncate text-foreground before:mr-1 before:content-['/']"
          >
            {name}
          </li>
        </ol>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <Gallery
          productId={slug}
          images={p.images.map((img, i) => ({
            url: img.url,
            alt: i === 0 ? name : ts("photo", { name, number: i + 1 }),
            // Only an AI photo has a mask; the slider asks for both.
            aiGenerated: Boolean(img.skinMask),
            skinMask: img.skinMask,
          }))}
          video={p.video && { ...p.video, length: clipLength(p.video.durationMs) }}
          labels={{
            prev: t("prevImage"),
            next: t("nextImage"),
            zoom: t("zoom"),
            close: tc("close"),
            ai: tp("aiImage"),
            position: t.raw("imagePosition") as string,
            skinTone: p.images.some((img) => img.skinMask) && {
              label: t("skinTone.label"),
              reset: t("skinTone.reset"),
              original: t("skinTone.original"),
              lighter: t.raw("skinTone.lighter") as string,
              darker: t.raw("skinTone.darker") as string,
            },
            video: p.video && {
              badge: t("video.badge"),
              ai: t("video.ai"),
              play: t("video.play", { name }),
              label: t("video.label", { name }),
              position: t.raw("video.position") as string,
              loading: t("video.loading"),
              fromPhotos: t("video.fromPhotos"),
            },
          }}
        />

        <div className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Link
                href={`/stores/${store.slug}`}
                prefetch={false}
                className="link-underline text-sm font-medium text-muted-foreground"
              >
                {store.name}
              </Link>
              <h1 className="mt-1 text-3xl leading-tight sm:text-4xl">{name}</h1>
            </div>
            {!preview && <ShareButton labels={share} url={url} title={name} className="shrink-0" />}
          </div>

          <div className="flex flex-col gap-5">
            <div data-keep-clear="">
              <p className="text-3xl font-semibold tabular-nums">
                {p.price ? formatPrice(p.price.amount, locale) : tp("askPrice")}
              </p>
              {p.price && p.postDate && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {ts("priceSource", {
                    date: format.dateTime(new Date(`${p.postDate}T00:00:00Z`), {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      timeZone: "UTC",
                    }),
                  })}
                </p>
              )}
              {p.price && !p.postDate && (
                <p className="mt-1 text-sm text-muted-foreground">{ts("priceOwn")}</p>
              )}
            </div>
            {store.whatsapp ? (
              <ContactLinks
                links={questions.map((question) => ({
                  question,
                  label: t(`contact.questions.${question}`),
                  href: whatsappLink(store.whatsapp!, message(question)),
                }))}
                legend={t("contact.legend")}
                label={t("whatsapp")}
              />
            ) : store.instagramUrl ? (
              <a
                href={store.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({
                  variant: "gold",
                  size: "lg",
                  className: "h-12 w-full text-base",
                })}
              >
                <AtSign aria-hidden />
                {ts("instagram")}
              </a>
            ) : null}
          </div>

          {p.description[locale] && (
            <p className="text-sm leading-relaxed">{p.description[locale]}</p>
          )}

          <section aria-labelledby="facts">
            <h2 id="facts" className="mb-3 text-xl">
              {t("factsTitle")}
            </h2>
            <table data-keep-clear="" className="w-full text-sm">
              <tbody>
                {facts.map(([k, v]) => (
                  <tr key={k} className="border-b last:border-0">
                    <th
                      scope="row"
                      className="py-2 pr-4 text-left font-normal text-muted-foreground"
                    >
                      {k}
                    </th>
                    <td className="py-2 text-right font-medium tabular-nums">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="flex flex-col items-start gap-2 text-xs text-muted-foreground">
            <p>{ts(fromPost(p) ? "source" : "sourceOwn")}</p>
            {p.postUrl && (
              <a
                href={p.postUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="touch-target relative link-underline"
              >
                {ts("post")}
              </a>
            )}
          </div>
        </div>
      </div>

      <section aria-labelledby="store" className="mt-12 lg:max-w-[calc(50%-1.5rem)]">
        <h2 id="store" className="mb-3 text-xl">
          {t("storeTitle")}
        </h2>
        <div className="flex flex-col gap-2 rounded-lg border p-4">
          <p className="flex items-center gap-2 font-medium">
            <StoreIcon aria-hidden className="size-4 text-gold-text" />
            <Link
              href={`/stores/${store.slug}`}
              prefetch={false}
              className="touch-target relative link-underline"
            >
              {store.name}
            </Link>
          </p>
          {(store.address || store.city) && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <MapPin aria-hidden className="size-4" />
              {store.address ?? store.city}
            </p>
          )}
          {store.openingHours && <OpeningHours value={store.openingHours} locale={locale} />}
          {store.description[locale] && (
            <p className="text-sm text-muted-foreground">{store.description[locale]}</p>
          )}
        </div>
      </section>

      {similar.length > 0 && (
        <section aria-labelledby="similar" className="mt-16">
          <h2 id="similar" className="mb-6 text-2xl">
            {t("similar")}
          </h2>
          <ProductGrid products={similar} belowFold />
        </section>
      )}
    </article>
  );
}
