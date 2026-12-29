import { expect, it, vi } from "vitest";
import { SAMPLE_STORES } from "@/lib/api/mock/samples";
import { GET } from "./route";

const { stores, matches } = vi.hoisted(() => ({ stores: vi.fn(), matches: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/api", () => ({
  api: {
    suggest: async (query: string) => ({ query, stores: [], categories: [], products: [] }),
    listSampleStores: stores,
    searchSamples: matches,
  },
}));

const ask = (q: string) => GET(new Request(`http://localhost/api/suggest?q=${q}`));

it("suggests prepared stores and products, and keeps such an answer nowhere (#646)", async () => {
  stores.mockResolvedValue(SAMPLE_STORES);
  matches.mockResolvedValue(null);
  const found = await ask("uydurma");
  expect(found.headers.get("Cache-Control")).toBe("no-store");
  const body = await found.json();
  expect(body.stores).toEqual([
    { slug: "uydurma-zergerlik", name: "Uydurma Zərgərlik", city: "Bakı" },
  ]);
  expect(body.products.map((p: { slug: string }) => p.slug)).toEqual([
    "uydurma-zergerlik-01",
    "uydurma-zergerlik-02",
  ]);
  // Hidden or deleted: gone from the next answer.
  stores.mockResolvedValue([]);
  const after = await ask("uydurma");
  expect(await after.json()).toMatchObject({ stores: [], products: [] });
  expect(after.headers.get("Cache-Control")).toContain("public");
});

it("suggests the prepared products the API finds by a synonym (#675)", async () => {
  stores.mockResolvedValue(SAMPLE_STORES);
  matches.mockResolvedValue([{ store: "uydurma-zergerlik", ref: "02" }]);
  const body = await (await ask("yuzuk")).json();
  expect(body.products.map((p: { slug: string }) => p.slug)).toEqual(["uydurma-zergerlik-02"]);
});
