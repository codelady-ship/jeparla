import { connection } from "next/server";
import { api } from "@/lib/api";

/**
 * The newest listed products, the same for everyone (#403): the browser picks and orders from
 * them by what it remembers, so nothing about the visitor is sent here.
 */
export async function GET() {
  await connection();
  const [page, categories] = await Promise.all([
    api.listProducts({ sort: "newest", size: 96 }),
    api.listCategories(),
  ]);
  const kinds = Object.fromEntries(categories.map((c) => [c.id, c.parentId ?? c.id]));
  return Response.json(
    { products: page.content, kinds },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
