import { api } from "@/lib/api";
import type { Product, ProductFilters, ProductSummary } from "@/types/api";

/** The most one request answers. */
const PAGE = 96;

/**
 * What the similar pieces of a product page are chosen from (#405): the newest of its own kind and metal, of its metal
 * and of its kind. The newest of the whole catalog would leave a rare kind without any once the catalog is large.
 */
export async function similarTo(
  p: Pick<Product, "categoryId" | "materialKind" | "material" | "metal">,
): Promise<ProductSummary[]> {
  const category = (await api.listCategories()).find((c) => c.id === p.categoryId)?.slug;
  const made: ProductFilters = p.metal
    ? { metal: p.metal }
    : p.material
      ? { material: [p.material] }
      : { kind: p.materialKind };
  const lists = await Promise.all(
    [...(category ? [{ category, ...made }] : []), made, ...(category ? [{ category }] : [])].map(
      (filters) => api.listProducts({ ...filters, size: PAGE }),
    ),
  );
  return [...new Map(lists.flatMap((l) => l.content).map((x) => [x.id, x])).values()];
}
