import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { SampleItem } from "@/lib/samples/catalog";
import type { SampleStore } from "@/types/sample";
import { SampleNotice } from "./sample-notice";
import { SampleProductCard } from "./sample-product-card";
import { SampleStoreCard } from "./sample-store-card";

/** Sample stores under the real ones (#646), never among them. */
export function SampleStoreSection({ stores }: { stores: SampleStore[] }) {
  const t = useTranslations("Samples");
  if (stores.length === 0) return null;
  return (
    <section
      id="samples"
      aria-labelledby="sample-stores-title"
      className="flex scroll-mt-24 flex-col gap-4 border-t pt-8"
    >
      <h2 id="sample-stores-title" className="text-2xl">
        {t("storesTitle")}
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((s) => (
          <li key={s.slug}>
            <SampleStoreCard store={s} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Products of sample stores under the catalog's results. */
export function SampleProductSection({ items }: { items: SampleItem[] }) {
  const t = useTranslations("Samples");
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="sample-products-title" className="flex flex-col gap-4 border-t pt-8">
      <h2 id="sample-products-title" className="text-2xl">
        {t("productsTitle")}
      </h2>
      <SampleNotice />
      <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 md:grid-cols-3">
        {items.map(({ store, product }) => (
          <li key={`${store.slug}-${product.ref}`} className="flex">
            <SampleProductCard product={product} store={store} />
          </li>
        ))}
      </ul>
      <Link
        href="/stores#samples"
        prefetch={false}
        className="touch-target relative self-start link-underline text-sm font-medium"
      >
        {t("allStores")}
      </Link>
    </section>
  );
}
