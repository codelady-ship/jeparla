import { PlayCircle } from "lucide-react";
import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { Fragment, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { Locale } from "@/i18n/routing";
import { formatDecimal, formatGrams, formatPrice } from "@/lib/money";
import type { Category, Fineness, OccasionCollection } from "@/types/api";
import { DIMENSION_KEYS, EVIDENCE_KINDS, type MerchantProduct } from "@/types/merchant";

/** Names of what a product refers to by id. */
export type SummaryNames = {
  categories: Category[];
  finenesses: Fineness[];
  collections: Pick<OccasionCollection, "id" | "name">[];
};

type Row = [label: string, value: ReactNode];

function Rows({ rows }: { rows: Row[] }) {
  const filled = rows.filter(([, value]) => value !== null && value !== undefined && value !== "");
  return (
    <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-2 text-sm">
      {filled.map(([label, value]) => (
        <Fragment key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words whitespace-pre-line">{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

function Photo({ src, alt, badge }: { src: string; alt: string; badge?: ReactNode }) {
  return (
    <a
      href={src}
      target="_blank"
      rel="noopener noreferrer"
      className="relative block aspect-[4/5] overflow-hidden rounded-md bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(min-width: 1024px) 18rem, (min-width: 640px) 30vw, 45vw"
        className="object-cover"
      />
      {badge && <span className="absolute top-2 left-2">{badge}</span>}
    </a>
  );
}

const heading = "font-sans text-base font-semibold";

/**
 * Everything the seller uploaded and typed for one product, read only (V79): the cabinet's product
 * page and the admin intake page show the same. Empty fields are left out.
 */
export async function ProductSummary({
  product,
  names,
}: {
  product: MerchantProduct;
  names: SummaryNames;
}) {
  const [locale, t, tf, tp, tpd] = await Promise.all([
    getLocale() as Promise<Locale>,
    getTranslations("Merchant.view"),
    getTranslations("Merchant.form"),
    getTranslations("Product"),
    getTranslations("Pdp"),
  ]);
  const p = product.input;
  const category = names.categories.find((c) => c.slug === p.category)?.name[locale];
  const fineness = names.finenesses.find((f) => String(f.id) === p.fineness)?.label;
  const occasions = names.collections
    .filter((c) => p.collectionIds?.includes(c.id))
    .map((c) => c.name[locale]);
  const ai = new Set(product.aiImageUrls ?? []);
  const money = (v: string) => (v ? formatPrice(v, locale) : null);
  const number = (v: string) => (v ? formatDecimal(v, locale) : null);
  const rule: Row[] =
    p.pricingMode === "METAL_LINKED"
      ? [
          [tf("pricing.fields.laborPerGram"), money(p.pricing.laborPerGram)],
          [tf("pricing.fields.laborFixed"), money(p.pricing.laborFixed)],
          [tf("pricing.fields.stonePrice"), money(p.pricing.stonePrice)],
          [tf("pricing.fields.markupPercent"), number(p.pricing.markupPercent)],
          [tf("pricing.fields.minPrice"), money(p.pricing.minPrice)],
          [tf("pricing.fields.maxPrice"), money(p.pricing.maxPrice)],
        ]
      : [];

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h3 className={heading}>{t("photos", { count: p.images.length })}</h3>
        {p.images.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noPhotos")}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {p.images.map((img, i) => (
              <li key={img.id}>
                <Photo
                  src={img.url}
                  alt={t("photoAlt", { name: p.name, n: i + 1 })}
                  badge={ai.has(img.url) && <Badge variant="secondary">{tp("aiImage")}</Badge>}
                />
              </li>
            ))}
          </ul>
        )}
        {product.video && (
          <a
            href={product.video.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 self-start text-sm underline underline-offset-4"
          >
            <PlayCircle aria-hidden className="size-4" />
            {t("video")}
          </a>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section className="flex flex-col gap-3">
          <h3 className={heading}>{t("details")}</h3>
          <Rows
            rows={[
              [tf("fields.name"), p.name],
              [t("nameIn", { lang: "EN" }), product.otherNames?.en],
              [t("nameIn", { lang: "RU" }), product.otherNames?.ru],
              [tf("fields.category"), category],
              [tf("fields.audience"), tf(`audience.${p.audience}`)],
              [tf("fields.metal"), p.metal && tp(`metal.${p.metal}`)],
              [tf("fields.fineness"), fineness],
              [tf("fields.material"), p.material && tp(`material.${p.material}`)],
              [tf("fields.description"), p.description],
              [tf("fields.keyFeatures"), p.keyFeatures?.join("\n")],
              [tf("fields.occasions"), occasions.join(", ")],
              ...DIMENSION_KEYS.map((k): Row => {
                const value = number(p.dimensions?.[k] ?? "");
                return [tf(`dimensions.${k}`), value && t("mm", { value })];
              }),
            ]}
          />
        </section>

        <div className="flex flex-col gap-8">
          <section className="flex flex-col gap-3">
            <h3 className={heading}>{t("variants", { count: p.variants.length })}</h3>
            <ul className="flex flex-col gap-2">
              {p.variants.map((v) => (
                <li key={v.key} className="rounded-lg border p-3">
                  <Rows
                    rows={[
                      [tf("fields.size"), v.size],
                      [tpd("facts.weight"), v.weightGrams && formatGrams(v.weightGrams, locale)],
                      [tpd("facts.price"), money(v.price)],
                      [tf("fields.stock"), tp(`stock.${v.stockStatus}`)],
                    ]}
                  />
                </li>
              ))}
            </ul>
            <Rows
              rows={[[tf("pricing.mode"), tf(`pricing.modes.${p.pricingMode}.title`)], ...rule]}
            />
          </section>

          {p.stones.length > 0 && (
            <section className="flex flex-col gap-3">
              <h3 className={heading}>{tpd("stonesTitle")}</h3>
              <ul className="flex flex-col gap-2">
                {p.stones.map((s) => (
                  <li key={s.key} className="rounded-lg border p-3">
                    <Rows
                      rows={[
                        [tf("fields.stoneType"), s.type && tpd(`stoneType.${s.type}`)],
                        [
                          tf("fields.origin"),
                          tf(s.origin === "NATURAL" ? "stones.natural" : "stones.labGrown"),
                        ],
                        [tf("fields.carat"), number(s.carat)],
                        [tf("fields.count"), s.count],
                        [tf("fields.certificateLab"), s.certificateLab],
                        [tf("fields.certificateNumber"), s.certificateNumber],
                      ]}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {EVIDENCE_KINDS.some((k) => p.evidence?.[k]) && (
        <section className="flex flex-col gap-3">
          <h3 className={heading}>{tf("evidence.title")}</h3>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {EVIDENCE_KINDS.map((k) => {
              const e = p.evidence?.[k];
              if (!e) return null;
              return (
                <li key={k} className="flex flex-col gap-1 text-sm">
                  <Photo src={e.url} alt={tf(`evidence.${k}.alt`)} />
                  <span className="font-medium">{tf(`evidence.${k}.title`)}</span>
                  {e.status && e.status !== "NONE" && (
                    <span className="text-muted-foreground">
                      {tf(`evidence.status.${e.status}`)}
                    </span>
                  )}
                  {e.checkNote && <span>{tf("evidence.reason", { reason: e.checkNote })}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
