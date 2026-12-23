import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/http";
import { userFetch } from "@/lib/auth/backend";
import type { ProductInput } from "@/types/merchant";
import { afterFailedSave, EMPTY_INPUT, type ProductDraft } from "./draft";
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

/** A small stand-in for the merchant API: products with photos and the rules of the backend. */
function fakeApi(photos: { id: number; aiGenerated?: boolean }[] = [], status = "APPROVED") {
  const calls: string[] = [];
  const keys: string[] = [];
  const products = new Map<number, { id: number; status: string; images: typeof photos }>();
  if (photos.length > 0) products.set(9, { id: 9, status, images: [...photos] });
  const created = new Map<string, number>();
  let nextPhoto = 200;
  let draftUsed = false;
  /** Refuses the next call that matches; `after` does the work first and loses the answer. */
  const fails: { match: string; error: ApiError; after?: boolean }[] = [];
  const conflict = (code: string) => new ApiError(409, "/x", code, code);

  const answer = (
    path: string,
    method: string,
    options: { body?: unknown; headers?: Record<string, string> },
  ): unknown => {
    if (path === "/merchant/products") {
      const key = options.headers?.["Idempotency-Key"] ?? "";
      keys.push(key);
      const id = created.get(key) ?? 100 + created.size;
      if (!created.has(key)) products.set(id, { id, status: "DRAFT", images: [] });
      created.set(key, id);
      return structuredClone(products.get(id));
    }
    const product = products.get(Number(path.split("/")[3]));
    if (!product) throw new ApiError(404, path, "not_found", "Not found");
    if (path.endsWith("/uploads")) {
      if (product.images.length >= 8) throw conflict("merchant.image_limit");
      return { key: "k", url: "https://r2.test", headers: {} };
    }
    if (path.endsWith("/images/order")) {
      const { imageIds } = options.body as { imageIds: number[] };
      if (
        [...imageIds].sort().join() !==
        product.images
          .map((i) => i.id)
          .sort()
          .join()
      )
        throw new ApiError(400, path, "merchant.image_order", "Order");
      product.images = imageIds.map((id) => product.images.find((i) => i.id === id)!);
      return structuredClone(product);
    }
    if (path.endsWith("/from-draft")) {
      if (draftUsed) throw new ApiError(404, path, "not_found", "Not found");
      draftUsed = true;
    }
    if (method === "DELETE") {
      const image = product.images.find((i) => path.endsWith(`/images/${i.id}`))!;
      const originals = product.images.filter((i) => !i.aiGenerated).length;
      if (product.images.length === 1 && product.status === "APPROVED")
        throw conflict("merchant.last_image");
      if (!image.aiGenerated && originals === 1 && product.images.length > 1)
        throw conflict("merchant.last_original");
      product.images = product.images.filter((i) => i !== image);
      return null;
    }
    if (path.endsWith("/images") || path.endsWith("/from-draft")) {
      product.images.push({ id: ++nextPhoto });
      return { id: nextPhoto };
    }
    return structuredClone(product);
  };

  vi.mocked(userFetch).mockImplementation((async (
    path: string,
    options: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
  ) => {
    const method = options.method ?? "GET";
    calls.push(`${method} ${path}`);
    const i = fails.findIndex((f) => `${method} ${path}`.includes(f.match));
    const [fail] = i < 0 ? [] : fails.splice(i, 1);
    if (fail && !fail.after) throw fail.error;
    const result = answer(path, method, options);
    if (fail) throw fail.error;
    return result;
  }) as unknown as typeof userFetch);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true })),
  );
  const ids = (id = 9) => products.get(id)?.images.map((i) => i.id);
  return { calls, keys, products, fails, ids };
}

const stored = (id: number) => ({ id: `img${id}`, url: `https://cdn/${id}.jpg`, name: "x" });

describe("saveProduct: a failure after the product is made (#536)", () => {
  afterEach(() => vi.unstubAllGlobals());

  const KEY = crypto.randomUUID();
  const draftOf = (input: ProductInput): ProductDraft => ({ input, done: [], savedAt: null });
  /** One press of "save" as the form does it; returns the draft for the next one. */
  const press = async (d: ProductDraft): Promise<ProductDraft | "saved"> => {
    const id = d.productId ?? null;
    const create = { idempotencyKey: KEY, retry: d.createKey !== undefined };
    try {
      await saveProduct("DRAFT", d.input, id, "en", create);
      return "saved";
    } catch (e) {
      const response = saveProblem(e);
      const sent = id === null ? { ...d, createKey: KEY } : d;
      return afterFailedSave(sent, true, response.status, await response.json());
    }
  };

  it.each([
    ["the photo limit", new ApiError(429, "/x", "rate_limited")],
    ["the storage", new ApiError(502, "/x", "storage.upload_failed")],
    ["a timeout", new ApiError(0, "/x")],
  ])("goes on with the same product after %s", async (_, error) => {
    const server = fakeApi();
    server.fails.push({ match: "/images/uploads", error });
    const next = await press(draftOf({ ...EMPTY_INPUT, images: [photo("a"), photo("b")] }));
    expect(next).toMatchObject({ productId: 100 });
    expect(await press(next as ProductDraft)).toBe("saved");
    expect([...server.products.keys()]).toEqual([100]);
    expect(server.ids(100)).toHaveLength(2);
  });

  it("does not ask for the draft photo again when a later step failed", async () => {
    const server = fakeApi();
    const input = { ...EMPTY_INPUT, images: [{ ...stored(0), id: "draft5" }] };
    server.fails.push({ match: "GET /merchant/products/100", error: new ApiError(503, "/x") });
    const next = await press(draftOf(input));
    expect(next).toMatchObject({ productId: 100, input: { images: [{ id: "img201" }] } });
    expect(await press(next as ProductDraft)).toBe("saved");
    expect(server.calls.filter((c) => c.endsWith("/from-draft"))).toHaveLength(1);
    expect(server.ids(100)).toEqual([201]);
  });

  it("finds a draft photo that was attached although the answer got lost", async () => {
    const server = fakeApi();
    const input = { ...EMPTY_INPUT, images: [{ ...stored(0), id: "draft5" }] };
    server.fails.push({ match: "/from-draft", error: new ApiError(0, "/x"), after: true });
    const next = await press(draftOf(input));
    expect(await press(next as ProductDraft)).toBe("saved");
    expect(server.ids(100)).toEqual([201]);
  });

  it("repeats the key when the create itself got no answer, and sends the newer form", async () => {
    const server = fakeApi();
    server.fails.push({
      match: "POST /merchant/products",
      error: new ApiError(0, "/x"),
      after: true,
    });
    const next = await press(draftOf({ ...EMPTY_INPUT, images: [photo("a")] }));
    expect(next).toMatchObject({ createKey: KEY });
    expect(await press(next as ProductDraft)).toBe("saved");
    expect(server.keys).toEqual([KEY, KEY]);
    expect([...server.products.keys()]).toEqual([100]);
    expect(server.calls).toContain("PUT /merchant/products/100");
  });

  it("keeps the key when the retry is refused too", async () => {
    const server = fakeApi();
    const create = "POST /merchant/products";
    server.fails.push({ match: create, error: new ApiError(0, "/x"), after: true });
    server.fails.push({ match: create, error: new ApiError(429, "/x", "rate_limited") });
    let next = await press(draftOf({ ...EMPTY_INPUT, images: [photo("a")] }));
    next = await press(next as ProductDraft);
    expect(await press(next as ProductDraft)).toBe("saved");
    expect([...server.products.keys()]).toEqual([100]);
  });

  it("makes a new product when the saved one was deleted", async () => {
    fakeApi();
    const kept = { ...photo("a"), id: "img201" };
    const next = await press({ ...draftOf({ ...EMPTY_INPUT, images: [kept] }), productId: 55 });
    expect(next).toMatchObject({ productId: undefined, input: { images: [{ id: "new-img201" }] } });
  });
});

describe("saveProduct: replaced photos (#538)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const save = (images: ProductInput["images"], seenImages?: number[]) =>
    saveProduct("DRAFT", { ...EMPTY_INPUT, images, seenImages }, 9, "en");

  it("attaches the new photo of a live product before it deletes the only old one", async () => {
    const server = fakeApi([{ id: 12 }]);
    await save([photo("a")], [12]);
    expect(server.ids()).toEqual([201]);
    expect(server.calls).toEqual([
      "GET /merchant/products/9",
      "PUT /merchant/products/9",
      "POST /merchant/products/9/images/uploads",
      "POST /merchant/products/9/images",
      "DELETE /merchant/products/9/images/12",
      "GET /merchant/products/9",
    ]);
  });

  it("replaces one photo of a full product", async () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8];
    const server = fakeApi(all.map((id) => ({ id })));
    await save([photo("a"), ...all.slice(1).map(stored)], all);
    expect(server.ids()).toEqual([201, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("deletes the AI photos before the last original", async () => {
    const server = fakeApi([{ id: 1 }, { id: 2, aiGenerated: true }], "DRAFT");
    await save([], [1, 2]);
    expect(server.calls.filter((c) => c.startsWith("DELETE"))).toEqual([
      "DELETE /merchant/products/9/images/2",
      "DELETE /merchant/products/9/images/1",
    ]);
  });

  it("keeps the old photo when the new one is refused", async () => {
    const server = fakeApi([{ id: 12 }]);
    const attach = vi.mocked(userFetch).getMockImplementation()!;
    vi.mocked(userFetch).mockImplementation((async (path: string, options: object) => {
      if (path === "/merchant/products/9/images")
        throw new ApiError(400, path, "merchant.image_blurry", TEXT);
      return attach(path, options);
    }) as unknown as typeof userFetch);
    await save([photo("a")], [12]).catch(() => undefined);
    expect(server.ids()).toEqual([12]);
  });

  it("does not delete a photo the form never showed (#528)", async () => {
    const server = fakeApi([{ id: 1 }, { id: 2 }, { id: 3, aiGenerated: true }]);
    await save([stored(1)], [1, 2]);
    expect(server.ids()).toEqual([1, 3]);
  });
});
