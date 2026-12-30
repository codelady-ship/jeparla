import { describe, expect, it } from "vitest";
import { sampleCall } from "@/lib/admin/samples";
import { mockApi } from "@/lib/api/mock";
import { CATEGORIES } from "@/lib/api/mock/fixtures";
import { SAMPLE_STORES } from "@/lib/api/mock/samples";
import type { ProductFilters } from "@/types/api";
import type { FoundSample } from "@/types/sample";
import {
  countSampleMaterials,
  countSamples,
  findSample,
  isSample,
  itemKey,
  mergedPage,
  sampleItems,
  sampleSlug,
  sampleStoresFor,
} from "./catalog";
import { inviteAnswers } from "./invite";

const find = (f: ProductFilters) => sampleItems(SAMPLE_STORES, f, CATEGORIES);
const refs = (f: ProductFilters) => find(f).map((i) => i.product.ref);

describe("prepared products in the catalog (#646)", () => {
  it("answers the filters it has a value for", () => {
    expect(refs({})).toEqual(["01", "02"]);
    expect(refs({ category: "uzukler" })).toEqual(["01"]);
    expect(refs({ metal: "GOLD" })).toEqual(["01"]);
    expect(refs({ kind: "PRECIOUS", fineness: [585] })).toEqual(["01"]);
    expect(refs({ q: "sırğa" })).toEqual(["02"]);
    expect(refs({ store: [SAMPLE_STORES[0].slug], city: "Bakı" })).toEqual(["01", "02"]);
    expect(refs({ minPrice: "420", maxPrice: "420.00" })).toEqual(["01"]);
  });

  it("is in no result an unknown value or a missing check would have to answer", () => {
    expect(refs({ kind: "FASHION" })).toEqual([]);
    expect(refs({ minWeight: "1" })).toEqual([]);
    expect(refs({ maxPrice: "10" })).toEqual([]);
    expect(refs({ verified: true })).toEqual([]);
    expect(refs({ inStock: true })).toEqual([]);
    expect(refs({ collection: "toy" })).toEqual([]);
    expect(refs({ store: ["another"] })).toEqual([]);
  });

  it("takes what the API's search finds instead of the names (#675)", () => {
    const byApi = (matches: FoundSample[] | null, f: ProductFilters = { q: "yuzuk" }) =>
      sampleItems(SAMPLE_STORES, f, CATEGORIES, matches).map((i) => i.product.ref);
    const second = [{ store: "uydurma-zergerlik", ref: "02" }];
    expect(byApi(second)).toEqual(["02"]);
    expect(byApi([])).toEqual([]);
    // A page that is gone stays gone, and the other filters still hold.
    expect(byApi([{ store: "another", ref: "02" }])).toEqual([]);
    expect(byApi(second, { q: "yuzuk", store: ["another"] })).toEqual([]);
    // Without an answer the names are searched.
    expect(byApi(null)).toEqual([]);
    expect(byApi(null, { q: "uydurma" })).toHaveLength(2);
  });

  it("has an address of its own", () => {
    const [item] = find({});
    expect(sampleSlug(item)).toBe("uydurma-zergerlik-01");
    expect(findSample(SAMPLE_STORES, "uydurma-zergerlik-01")?.product.ref).toBe("01");
    expect(findSample(SAMPLE_STORES, "uydurma-zergerlik-99")).toBeNull();
    expect(findSample([], "uydurma-zergerlik-01")).toBeNull();
  });

  it("counts them in their categories", () => {
    const before = CATEGORIES.find((c) => c.slug === "uzukler")!.productCount;
    const after = countSamples(CATEGORIES, SAMPLE_STORES).find((c) => c.slug === "uzukler")!;
    expect(after.productCount).toBe(before + 1);
  });

  it("pages real and prepared products as one list, each once, in every order", async () => {
    const real = (await mockApi.listProducts({ size: 96 })).totalElements;
    for (const sort of [undefined, "newest", "price_asc", "price_desc", "weight_asc"] as const) {
      const keys: (string | number)[] = [];
      const prices: number[] = [];
      let total = 1;
      for (let page = 0; page < total; page++) {
        const got = await mergedPage({ sort, page, size: 7 }, find({}), (f) =>
          mockApi.listProducts(f),
        );
        expect(got.totalElements).toBe(real + 2);
        total = got.totalPages;
        keys.push(...got.content.map(itemKey));
        for (const x of got.content) {
          const price = isSample(x) ? x.product.price : x.priceFrom;
          prices.push(price ? Number(price.amount) : NaN);
        }
      }
      expect(new Set(keys).size).toBe(real + 2);
      expect(keys).toHaveLength(real + 2);
      if (sort?.startsWith("price")) {
        // The one without a price is the last.
        expect(prices.pop()).toBeNaN();
        const sorted = [...prices].sort((a, b) => (sort === "price_asc" ? a - b : b - a));
        expect(prices).toEqual(sorted);
      }
    }
  });

  it("lists the stores by city and name, never for a service", () => {
    expect(sampleStoresFor(SAMPLE_STORES, { city: "Bakı", q: "uyd" })).toHaveLength(1);
    expect(sampleStoresFor(SAMPLE_STORES, { city: "Gəncə" })).toEqual([]);
    expect(sampleStoresFor(SAMPLE_STORES, { service: "repair" })).toEqual([]);
  });
});

describe("take-over link", () => {
  it("answers the questions the page already answers, and asks what the chat would refuse", () => {
    const invite = {
      slug: "bir",
      name: "Mağaza Bir",
      sellerKind: "PRECIOUS" as const,
      city: "Atlantida",
      address: "Nizami küçəsi 10",
      whatsapp: null,
      productCount: 2,
      products: [],
    };
    expect(inviteAnswers(invite)).toEqual({
      kind: "PRECIOUS",
      storeName: "Mağaza Bir",
      address: "Nizami küçəsi 10",
    });
    expect(inviteAnswers({ ...invite, address: null, city: "Bakı" })).not.toHaveProperty("address");
  });
});

describe("panel calls", () => {
  it("passes on the listed calls only", () => {
    expect(sampleCall("POST", [])).toBe("/admin/sample-stores");
    expect(sampleCall("PUT", ["7", "status"])).toBe("/admin/sample-stores/7/status");
    expect(sampleCall("PUT", ["7", "products", "3", "status"])).toBe(
      "/admin/sample-stores/7/products/3/status",
    );
    expect(sampleCall("DELETE", ["7", "requests", "3"])).toBe("/admin/sample-stores/7/requests/3");
    expect(sampleCall("PUT", ["7"])).toBeNull();
    expect(sampleCall("POST", ["7", "..", "..", "users"])).toBeNull();
    expect(sampleCall("DELETE", ["7/link"])).toBe("/admin/sample-stores/7/link");
  });
});

describe("prepared products by material (#640)", () => {
  const [store] = SAMPLE_STORES;
  const [first] = store.products;
  const stores = [
    {
      ...store,
      products: [
        { ...first, ref: "M-1", metal: null, fineness: null, material: "PEARL" as const },
        { ...first, ref: "M-2", metal: null, fineness: null, material: "GOLD_PLATED" as const },
        { ...first, ref: "M-3", metal: null, fineness: null, material: null },
      ],
    },
  ];

  it("finds them by what is written only", () => {
    expect(sampleItems(stores, { material: ["PEARL"] }, []).map((i) => i.product.ref)).toEqual([
      "M-1",
    ]);
    expect(sampleItems(stores, { metal: "GOLD" }, [])).toEqual([]);
  });

  it("counts them next to the real ones, an unknown material nowhere", () => {
    const real = [
      { metal: "GOLD" as const, material: null, productCount: 4 },
      { metal: null, material: "PEARL" as const, productCount: 2 },
    ];
    expect(countSampleMaterials(real, stores)).toEqual([
      real[0],
      { ...real[1], productCount: 3 },
      { metal: null, material: "GOLD_PLATED", productCount: 1 },
    ]);
  });
});
