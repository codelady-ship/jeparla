import { describe, expect, it } from "vitest";
import { sampleCall } from "@/lib/admin/samples";
import { CATEGORIES } from "@/lib/api/mock/fixtures";
import { SAMPLE_STORES } from "@/lib/api/mock/samples";
import { gaps, sampleItems, sampleStoresFor } from "./catalog";
import { inviteAnswers } from "./invite";

const refs = (f: Parameters<typeof sampleItems>[1], limit = 12) =>
  sampleItems(SAMPLE_STORES, f, CATEGORIES, limit).map((i) => i.product.ref);

describe("sample products in the catalog (#646)", () => {
  it("answers a category with the ones under it, a metal and a search", () => {
    expect(refs({})).toEqual(["01", "02"]);
    expect(refs({}, 1)).toEqual(["01"]);
    expect(refs({ category: SAMPLE_STORES[0].products[0].categorySlug! })).toEqual(["01"]);
    expect(refs({ metal: "GOLD" })).toEqual(["01"]);
    expect(refs({ q: "sırğa" })).toEqual(["02"]);
  });

  it("stays out of later pages and of every filter an unknown value cannot answer", () => {
    expect(refs({ page: 1 })).toEqual([]);
    expect(refs({ minPrice: "10" })).toEqual([]);
    expect(refs({ fineness: [585] })).toEqual([]);
    expect(refs({ verified: true })).toEqual([]);
  });

  it("lists sample stores by city and name, never for a service", () => {
    expect(sampleStoresFor(SAMPLE_STORES, { city: "Bakı", q: "nüm" })).toHaveLength(1);
    expect(sampleStoresFor(SAMPLE_STORES, { city: "Gəncə" })).toEqual([]);
    expect(sampleStoresFor(SAMPLE_STORES, { service: "repair" })).toEqual([]);
  });

  it("names what the store has not said", () => {
    const [ring, hoops] = SAMPLE_STORES[0].products;
    expect(gaps(ring)).toEqual(["weight"]);
    expect(gaps(hoops)).toEqual(["material", "fineness", "weight", "price"]);
    expect(gaps({ ...hoops, material: "STAINLESS_STEEL" })).toEqual(["weight", "price"]);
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
