import { getTranslations } from "next-intl/server";
import { ProductGrid } from "@/components/product/product-grid";
import { api } from "@/lib/api";

/** Fewer than this many is no list, only a few visits. */
const MIN = 4;

/** Products with the most real interest (#402). There are no sales on the site, so it never says "sold". */
export async function MostWanted() {
  const products = await api.listMostWanted().catch(() => []);
  if (products.length < MIN) return null;
  const t = await getTranslations("Catalog.mostWanted");
  return (
    <section aria-labelledby="most-wanted" className="mt-16">
      <h2 id="most-wanted" className="text-2xl sm:text-3xl">
        {t("title")}
      </h2>
      <p className="mt-1 mb-6 max-w-2xl text-sm text-muted-foreground">{t("text")}</p>
      <ProductGrid products={products} belowFold morph={false} />
    </section>
  );
}
