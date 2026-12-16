import { connection } from "next/server";
import { api } from "@/lib/api";

/**
 * The newest listed products, the same for everyone (#403): the browser picks and orders from
 * them by what it remembers, so nothing about the visitor is sent here.
 */
export async function GET() {
  await connection();
  const page = await api.listProducts({ sort: "newest", size: 96 });
  return Response.json(page.content, { headers: { "Cache-Control": "public, max-age=300" } });
}
