import { expect, it, vi } from "vitest";
import { PATCH } from "./route";

const { decide, revalidateTag } = vi.hoisted(() => ({ decide: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/api", () => ({ USING_MOCK: false }));
vi.mock("@/lib/api/admin", () => ({ adminApi: {} }));
vi.mock("@/lib/api/live", () => ({ MISSING_TAG: "missing", SAMPLES_TAG: "samples" }));
vi.mock("@/lib/admin/live", () => ({ decideStore: decide }));
vi.mock("@/lib/admin/server", () => ({
  readDecision: async () => ({ id: 4, decision: { action: "approve", reason: "" } }),
}));

const call = () =>
  PATCH(new Request("http://localhost/", { method: "PATCH" }), {
    params: Promise.resolve({ id: "4" }),
  });

/** #646: the approved store's page takes the address of its sample page, without waiting for the cache. */
it("renews the sample pages and the missing stores after a decision that was taken", async () => {
  decide.mockResolvedValueOnce(Response.json({}, { status: 409 }));
  await call();
  expect(revalidateTag).not.toHaveBeenCalled();
  decide.mockResolvedValueOnce(Response.json({ status: "APPROVED" }));
  await call();
  expect(revalidateTag.mock.calls).toEqual([
    ["samples", { expire: 0 }],
    ["missing", { expire: 0 }],
  ]);
});
