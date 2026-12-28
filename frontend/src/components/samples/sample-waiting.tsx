import { getTranslations } from "next-intl/server";
import type { SampleProduct } from "@/types/sample";
import { SampleProductCard } from "./sample-product-card";

/**
 * On the page of an approved store that took its sample page over (#662): prepared products it has not finished yet,
 * as the sample page showed them, with what is still asked from the store.
 */
export async function SampleWaiting({ products }: { products: SampleProduct[] }) {
  const t = await getTranslations("Samples");
  return (
    <section aria-labelledby="waiting-products" className="mt-10 flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 id="waiting-products" className="text-2xl">
          {t("waitingTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("waitingText")}</p>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 md:grid-cols-3 lg:grid-cols-4">
        {products.map((p) => (
          <li key={p.ref} className="flex">
            <SampleProductCard product={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}
