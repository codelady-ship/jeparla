import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { ApiError, type RequestOptions } from "@/lib/api/http";
import { hasNoStore } from "@/lib/merchant/server";
import type { MerchantApi } from "@/lib/api/merchant";
import { applyWithStore } from "./apply";
import type { SellerApplication } from "./schemas";

const PRODUCT_TRY = crypto.randomUUID();
let application: SellerApplication;

/** A fake backend: per "METHOD path" either an answer or an error to throw. */
function backend(answers: Record<string, unknown>) {
  const calls: { route: string; options: RequestOptions }[] = [];
  const call = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
    const route = `${options.method ?? "GET"} ${path}`;
    calls.push({ route, options });
    const answer = answers[route] ?? new ApiError(404, route);
    if (answer instanceof Error) throw answer;
    return answer as T;
  };
  return { call, calls, routes: () => calls.map((c) => c.route) };
}

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const [category] = await api.listCategories();
  const [fineness] = await api.listFinenesses();
  application = {
    store: {
      storeName: "Ayzer",
      whatsapp: "0501234567",
      city: "Baki",
      address: "Nizami kuc. 10",
      social: "",
      legalType: "SOLE_TRADER",
      sellerKind: "PRECIOUS",
      taxId: "1234567802",
      codeAccepted: true,
    },
    product: {
      productName: "Uzuk",
      category: category.slug,
      fineness: String(fineness.id),
      weight: "3.25",
      price: "450.00",
    },
    photos: [{ id: "p1", name: "uzuk.jpg", url: "data:image/jpeg;base64,AAAA" }],
    productKey: PRODUCT_TRY,
  };
});
afterEach(() => vi.restoreAllMocks());

describe("store application (#533)", () => {
  it("says the store is not saved, and sends nothing after it", async () => {
    const b = backend({
      "POST /merchant/stores": new ApiError(503, "x", null, "Server cavab vermir."),
      "GET /merchant/store": new ApiError(404, "x", "merchant.no_store"),
    });
    await expect(applyWithStore(b.call, application)).resolves.toEqual({
      storeSaved: false,
      productSaved: false,
      photosSaved: 0,
      errors: { form: "Server cavab vermir." },
    });
    expect(b.routes()).toEqual(["POST /merchant/stores", "GET /merchant/store"]);
  });

  it("names the wizard field of a refused store", async () => {
    const b = backend({
      "POST /merchant/stores": new ApiError(400, "x", null, "Yoxlayin.", [
        { field: "name", message: "Ad qisadir." },
      ]),
    });
    const r = await applyWithStore(b.call, application);
    expect(r.storeSaved).toBe(false);
    expect(r.errors).toMatchObject({ storeName: "Ad qisadir." });
  });

  it("keeps the store and does not call a refused product saved", async () => {
    const b = backend({
      "POST /merchant/stores": { id: 1 },
      "POST /merchant/products": new ApiError(400, "x", null, "Yoxlayin.", [
        { field: "variants[0].price", message: "Qiymet duzgun deyil." },
      ]),
    });
    await expect(applyWithStore(b.call, application)).resolves.toEqual({
      storeSaved: true,
      productSaved: false,
      photosSaved: 0,
      errors: { form: "Yoxlayin.", price: "Qiymet duzgun deyil." },
    });
    // The photos were not turned into drafts: they wait for the product.
    expect(b.routes()).toEqual(["POST /merchant/stores", "POST /merchant/products"]);
  });

  it("goes on when the store is there from an earlier try, with the same product key", async () => {
    const b = backend({
      "POST /merchant/stores": new ApiError(409, "x", "merchant.store_exists"),
      "GET /merchant/store": { id: 1 },
      "POST /merchant/products": { id: 42 },
    });
    const r = await applyWithStore(b.call, { ...application, photos: [] });
    expect(r).toMatchObject({ storeSaved: true, productSaved: true, productId: 42 });
    expect(b.calls.at(-1)?.options.headers).toEqual({ "Idempotency-Key": PRODUCT_TRY });
  });
});

describe("a seller without a store (#533)", () => {
  const seller = { name: "Leyla", email: "+994501234567", role: "MERCHANT" as const };
  const withStore = (store: () => Promise<unknown>) => ({ store }) as unknown as MerchantApi;
  it("is only the backend's merchant.no_store, never an outage", async () => {
    const no = withStore(() => Promise.reject(new ApiError(404, "x", "merchant.no_store")));
    const down = withStore(() => Promise.reject(new ApiError(0, "x")));
    await expect(hasNoStore({ session: seller, api: no })).resolves.toBe(true);
    await expect(hasNoStore({ session: seller, api: down })).resolves.toBe(false);
    await expect(
      hasNoStore({ session: seller, api: withStore(async () => ({ id: 1 })) }),
    ).resolves.toBe(false);
  });
});
