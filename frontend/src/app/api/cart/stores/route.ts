import { connection } from "next/server";
import { api } from "@/lib/api";

/**
 * The WhatsApp numbers of the stores in a cart (#359): product cards carry the store's name
 * and slug, the number is on the public store page. At most 100 stores, unknown ones left out.
 */
export async function GET(request: Request) {
  await connection();
  const raw = new URL(request.url).searchParams.get("slugs") ?? "";
  const slugs = [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => /^[a-z0-9-]{1,80}$/.test(s)),
    ),
  ].slice(0, 100);
  const stores = await Promise.all(slugs.map((s) => api.getStore(s).catch(() => null)));
  return Response.json(
    stores.flatMap((s) => (s ? [{ slug: s.slug, whatsapp: s.whatsapp }] : [])),
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
