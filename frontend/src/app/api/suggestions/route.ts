import { connection } from "next/server";
import { api } from "@/lib/api";

/** Newest pieces of each kind; the browser shows a few of them. */
const PER_KIND = 24;

/**
 * The newest listed products of every kind, the same for everyone (#403): the browser picks and orders from
 * them by what it remembers, so nothing about the visitor is sent here.
 */
export async function GET() {
  await connection();
  const categories = await api.listCategories();
  const lists = await Promise.all(
    categories
      .filter((c) => c.parentId === null && c.productCount > 0)
      .map((c) => api.listProducts({ category: c.slug, sort: "newest", size: PER_KIND })),
  );
  const kinds = Object.fromEntries(categories.map((c) => [c.id, c.parentId ?? c.id]));
  return Response.json(
    { products: lists.flatMap((l) => l.content), kinds },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
