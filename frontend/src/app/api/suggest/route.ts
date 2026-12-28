import { connection } from "next/server";
import { api } from "@/lib/api";
import { sampleItems, sampleSlug, sampleStoresFor } from "@/lib/samples/catalog";
import { preparedStores } from "@/lib/samples/server";

const PER_GROUP = 5;

/**
 * Grouped autocomplete for the header search (#18). Runs on the server, so the
 * browser never downloads the catalog; the real backend endpoint replaces the mock
 * behind `api` (PLAN 6.2).
 */
export async function GET(request: Request) {
  await connection();
  const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const [result, prepared, matches] = await Promise.all([
    api.suggest(q),
    q ? preparedStores() : [],
    q ? api.searchSamples(q) : null,
  ]);
  // The prepared pages (#646) fill the places the joined stores leave.
  const stores = sampleStoresFor(prepared, { q })
    .slice(0, Math.max(0, PER_GROUP - result.stores.length))
    .map(({ slug, name, city }) => ({ slug, name, city: city ?? "" }));
  const products = sampleItems(prepared, { q }, [], matches)
    .slice(0, Math.max(0, PER_GROUP - result.products.length))
    .map((item) => {
      const { name, material, metal, fineness, price } = item.product;
      return { slug: sampleSlug(item), name, material, metal, fineness, priceFrom: price };
    });
  return Response.json(
    {
      ...result,
      stores: [...result.stores, ...stores],
      products: [...result.products, ...products],
    },
    {
      headers: {
        // A page its store wants gone leaves the suggestions at once: no browser or CDN may keep it.
        "Cache-Control":
          stores.length + products.length > 0
            ? "no-store"
            : "public, max-age=60, stale-while-revalidate=300",
      },
    },
  );
}
