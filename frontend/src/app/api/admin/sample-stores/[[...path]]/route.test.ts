import { expect, it, vi } from "vitest";
import { DELETE, PUT } from "./route";

const { forwardJson, revalidateTag } = vi.hoisted(() => ({
  forwardJson: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/api/live", () => ({ SAMPLES_TAG: "samples" }));
vi.mock("@/lib/api/forward", () => ({ forwardJson }));
vi.mock("@/lib/admin/server", () => ({
  notFound: () => new Response(null, { status: 404 }),
  readAdmin: async () => ({ data: { open: false } }),
}));

const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const request = (method: string) => new Request("http://localhost/", { method });

/** #646: "we delete it at once" holds for every list and page, which all read the store under this one tag. */
it("takes a hidden or deleted store, or one hidden product, out of the cache at once, and only after the server did it", async () => {
  forwardJson.mockImplementation(async () => new Response(null, { status: 503 }));
  await DELETE(request("DELETE"), ctx("7"));
  expect(revalidateTag).not.toHaveBeenCalled();

  forwardJson.mockImplementation(async () => new Response(null, { status: 200 }));
  await PUT(request("PUT"), ctx("7", "status"));
  await PUT(request("PUT"), ctx("7", "products", "3", "status"));
  await DELETE(request("DELETE"), ctx("7"));
  expect(revalidateTag.mock.calls).toEqual([
    ["samples", { expire: 0 }],
    ["samples", { expire: 0 }],
    ["samples", { expire: 0 }],
  ]);
});
