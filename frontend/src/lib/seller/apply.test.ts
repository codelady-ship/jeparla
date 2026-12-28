import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type RequestOptions } from "@/lib/api/http";
import { hasNoStore } from "@/lib/merchant/server";
import type { MerchantApi } from "@/lib/api/merchant";
import { applyWithStore } from "./apply";
import type { SellerApplication } from "./schemas";

const application: SellerApplication = {
  store: {
    storeName: "Ayzer",
    whatsapp: "0501234567",
    city: "Baki",
    address: "Nizami kuc. 10",
    legalType: "SOLE_TRADER",
    sellerKind: "PRECIOUS",
    taxId: "1234567802",
    codeAccepted: true,
  },
};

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

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("store application (#533)", () => {
  it("says the store is not saved", async () => {
    const b = backend({
      "POST /merchant/stores": new ApiError(503, "x", null, "Server cavab vermir."),
      "GET /merchant/store": new ApiError(404, "x", "merchant.no_store"),
    });
    await expect(applyWithStore(b.call, application)).resolves.toEqual({
      storeSaved: false,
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

  it("goes on when the store is there from an earlier try", async () => {
    const b = backend({
      "POST /merchant/stores": new ApiError(409, "x", "merchant.store_exists"),
      "GET /merchant/store": { id: 1 },
    });
    await expect(applyWithStore(b.call, application)).resolves.toEqual({ storeSaved: true });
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
