import { apiFetch, isNotFound } from "./http";
import { mockApi } from "./mock";
import { findSample } from "@/lib/samples/catalog";
import type { SampleStore } from "@/types/sample";

/**
 * Does a public product, store or category exist? Asked by the proxy before a detail page
 * renders: the page streams (Cache Components), so a notFound() inside it can only add a
 * noindex tag to a 200. Answering here gives crawlers and visitors a real 404.
 *
 * Answers are kept in memory for a few minutes per server instance (the proxy runs often;
 * the catalog changes rarely). When the backend cannot be asked, the page is let through
 * and shows its own error or 404 state: this check never turns an outage into a 404.
 */
export type DetailKind = "products" | "stores" | "categories" | "collections";

/** Kinds answered from a public list (no detail endpoint): the slug must be in it. */
const LISTED: DetailKind[] = ["categories", "collections"];

const TTL_FOUND = 5 * 60_000;
const TTL_MISSING = 60_000;
const MAX_ENTRIES = 2_000;
const memory = new Map<string, { exists: boolean; until: number }>();

/** Names the visitor: the API counts its limits per visitor, not for the whole site (`relayHeaders`). */
type Visitor = Record<string, string>;

async function ask(
  kind: DetailKind,
  slug: string,
  mock: boolean,
  headers: Visitor,
): Promise<boolean | null> {
  if (mock) {
    if (kind === "products")
      return (
        (await mockApi.getProduct(slug)) !== null ||
        findSample(await mockApi.listSampleStores(), slug) !== null
      );
    if (kind === "stores")
      return (
        (await mockApi.getStore(slug)) !== null ||
        (await mockApi.listSampleStores()).some((s) => s.slug === slug)
      );
    if (kind === "collections")
      return (await mockApi.listCollections()).some((c) => c.slug === slug);
    return (await mockApi.listCategories()).some((c) => c.slug === slug);
  }
  try {
    if (LISTED.includes(kind)) {
      const all = await apiFetch<{ slug: string }[]>(`/${kind}`, { headers, timeoutMs: 3_000 });
      return all.some((c) => c.slug === slug);
    }
    await apiFetch(`/${kind}/${encodeURIComponent(slug)}`, { headers, timeoutMs: 3_000 });
    return true;
  } catch (e) {
    // The page of a store that has not joined (#646) is on the same address.
    if (kind === "stores" && isNotFound(e)) return sampleExists(slug, headers);
    if (kind === "products" && isNotFound(e)) return sampleProductExists(slug, headers);
    return isNotFound(e) ? false : null;
  }
}

async function sampleExists(slug: string, headers: Visitor): Promise<boolean | null> {
  try {
    await apiFetch(`/sample-stores/${encodeURIComponent(slug)}`, { headers, timeoutMs: 3_000 });
    return true;
  } catch (e) {
    return isNotFound(e) ? false : null;
  }
}

async function sampleProductExists(slug: string, headers: Visitor): Promise<boolean | null> {
  try {
    const stores = await apiFetch<SampleStore[]>("/sample-stores", { headers, timeoutMs: 3_000 });
    return findSample(stores, slug) !== null;
  } catch {
    return null;
  }
}

export async function detailExists(
  kind: DetailKind,
  slug: string,
  mock: boolean,
  visitor: Visitor = {},
) {
  const key = `${kind}/${slug}`;
  const now = Date.now();
  const hit = memory.get(key);
  if (hit && hit.until > now) return hit.exists;
  const exists = await ask(kind, slug, mock, visitor);
  if (exists === null) return true;
  if (memory.size >= MAX_ENTRIES) memory.clear();
  memory.set(key, { exists, until: now + (exists ? TTL_FOUND : TTL_MISSING) });
  return exists;
}
