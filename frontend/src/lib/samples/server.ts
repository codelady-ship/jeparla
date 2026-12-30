import { api } from "@/lib/api";
import type { Category, ProductFilters } from "@/types/api";
import { mergedPage, sampleItems } from "./catalog";

/**
 * The prepared stores (#646) for a public list. They are extra: no list fails because of them. Always read here or by
 * `api.listSampleStores`, whose cache tag takes a hidden or deleted page out of every list at once.
 */
export const preparedStores = (copy?: "page" | "request") =>
  api.listSampleStores(copy).catch(() => []);

/** GET /products with the products of the prepared stores in it. */
export async function listCatalog(
  filters: ProductFilters & { size: number },
  categories: Category[],
  copy?: "page" | "request",
) {
  const samples = sampleItems(await preparedStores(copy), filters, categories);
  return mergedPage(filters, samples, (f) => api.listProducts(f));
}
