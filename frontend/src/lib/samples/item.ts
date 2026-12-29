import type { ProductSummary } from "@/types/api";
import type { SampleProduct, SampleStore } from "@/types/sample";

// Apart from the catalog queries: product cards also render in the browser and need only this.

/** A product of a page prepared before its store joined (#646). */
export type SampleItem = {
  store: SampleStore;
  product: SampleProduct;
  /** Leads here instead of the product page: the admin looks at a page that is not on the site yet. */
  href?: string;
};

/** What the lists show side by side: products of joined stores and of prepared pages. */
export type CatalogItem = ProductSummary | SampleItem;

export const isSample = (item: CatalogItem): item is SampleItem => "product" in item;

/** The address of a prepared product: its store and its number there. */
export const sampleSlug = ({ store, product }: SampleItem) =>
  `${store.slug}-${product.ref.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

export const itemKey = (item: CatalogItem) => (isSample(item) ? sampleSlug(item) : item.id);

/** The store's Instagram is named as the source only of what has its post there (#685). */
export const fromPost = (p: Pick<SampleProduct, "postUrl" | "postDate">) =>
  Boolean(p.postUrl || p.postDate);
