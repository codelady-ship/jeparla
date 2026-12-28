import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/http";
import { DELETE } from "./route";
import { PATCH } from "./status/route";

const { userFetch, revalidateTag } = vi.hoisted(() => ({
  userFetch: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/api", () => ({ USING_MOCK: false }));
vi.mock("@/lib/api/live", () => ({ SAMPLES_TAG: "samples" }));
vi.mock("@/lib/api/merchant", () => ({ merchantApi: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ userFetch }));
vi.mock("@/lib/merchant/save", () => ({ saveProblem: vi.fn(), saveProduct: vi.fn() }));
vi.mock("@/lib/merchant/server", () => ({ merchantOr401: async () => ({ role: "MERCHANT" }) }));

const ctx = (id = "4") => ({ params: Promise.resolve({ id }) });
const remove = (id?: string) =>
  DELETE(new Request("http://localhost/", { method: "DELETE" }), ctx(id));
const hide = () =>
  PATCH(
    new Request("http://localhost/", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "INACTIVE" }),
    }),
    ctx(),
  );

beforeEach(() => vi.clearAllMocks());

/** #663: a deleted or hidden product leaves the cached public pages at once. */
it("renews the catalog after a delete and after a hide", async () => {
  userFetch.mockResolvedValueOnce(null);
  expect((await remove()).status).toBe(200);
  expect(userFetch.mock.calls[0][0]).toBe("/merchant/products/4");
  expect(userFetch.mock.calls[0][1].method).toBe("DELETE");
  userFetch.mockResolvedValueOnce({ id: 4, status: "INACTIVE" });
  expect((await hide()).status).toBe(200);
  const renewed = [
    ["catalog", { expire: 0 }],
    ["samples", { expire: 0 }],
  ];
  expect(revalidateTag.mock.calls).toEqual([...renewed, ...renewed]);
});

it("passes on the refusal for another store's product and keeps the cache", async () => {
  const refusal = Object.assign(Object.create(ApiError.prototype), {
    status: 403,
    code: "auth.forbidden",
    detail: "Bu məhsul sizin deyil.",
    fieldErrors: [],
  });
  userFetch.mockRejectedValue(refusal);
  expect((await remove()).status).toBe(403);
  expect((await hide()).status).toBe(403);
  expect((await remove("x")).status).toBe(404);
  expect(revalidateTag).not.toHaveBeenCalled();
});
