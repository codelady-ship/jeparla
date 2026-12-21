import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/http";
import { userFetch } from "@/lib/auth/backend";
import { EMPTY_INPUT } from "./draft";
import { PhotosRefused, saveProblem, saveProduct } from "./save";

vi.mock("@/lib/api", () => ({ api: { listCategories: async () => [] } }));
vi.mock("@/lib/auth/backend", () => ({ userFetch: vi.fn() }));
vi.mock("./backend", async (actual) => ({
  ...(await actual<typeof import("./backend")>()),
  toProductRequest: () => ({}),
}));

const TEXT = "The photo is blurry.";
const photo = (id: string) => ({ id, url: "data:image/jpeg;base64,YQ==", name: id });

describe("saveProduct: refused photos (#398)", () => {
  /** Upload keys in the order they are asked for; the second photo is refused. */
  let uploads = 0;
  const attachBodies: Record<string, unknown>[] = [];

  beforeEach(() => {
    uploads = 0;
    attachBodies.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true })),
    );
    vi.mocked(userFetch).mockImplementation((async (path: string, options: { body?: unknown }) => {
      if (path === "/merchant/products") return { id: 7, status: "DRAFT", images: [] };
      if (path.endsWith("/uploads"))
        return { key: `k${++uploads}`, url: "https://r2.test", headers: {} };
      const body = options.body as Record<string, unknown>;
      attachBodies.push(body);
      if (body.key === "k2") throw new ApiError(400, path, "merchant.image_blurry", TEXT);
      return { id: 100 + attachBodies.length };
    }) as unknown as typeof userFetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("saves the other photos and names the product and the refused photo", async () => {
    const input = { ...EMPTY_INPUT, images: [photo("a"), photo("b"), photo("fit-c")] };
    const error = await saveProduct("DRAFT", input, null, "en").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PhotosRefused);
    expect(attachBodies.map((b) => b.processed)).toEqual([undefined, undefined, true]);
    const response = saveProblem(error);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      errors: { images: TEXT },
      productId: 7,
      attached: { a: 101, "fit-c": 103 },
      refused: { b: TEXT },
    });
  });

  it("sends the AI mark of a photo (#501)", async () => {
    const ai = { ...photo("c"), aiGenerated: true };
    const input = { ...EMPTY_INPUT, images: [photo("a"), photo("b"), ai] };
    await saveProduct("DRAFT", input, null, "en").catch(() => undefined);
    expect(attachBodies.map((b) => b.aiGenerated)).toEqual([undefined, undefined, true]);
  });

  it("passes every other error on", async () => {
    vi.mocked(userFetch).mockRejectedValue(new ApiError(409, "/x", "merchant.image_limit", "Full"));
    const error = await saveProduct("DRAFT", EMPTY_INPUT, null, "en").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(saveProblem(error).status).toBe(409);
  });
});
