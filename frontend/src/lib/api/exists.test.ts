import { afterEach, expect, it, vi } from "vitest";
import { detailExists } from "./exists";

afterEach(() => vi.restoreAllMocks());

it("names the visitor in every call, so one visitor cannot use up the limit of the site", async () => {
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url) =>
      String(url).endsWith("/sample-stores")
        ? Response.json([])
        : Response.json({ code: "not_found" }, { status: 404 }),
    );
  const visitor = { "X-Jeparla-Client-Ip": "203.0.113.7" };

  expect(await detailExists("stores", "no-such-store", false, visitor)).toBe(false);
  expect(await detailExists("products", "no-such-product", false, visitor)).toBe(false);

  expect(fetchMock).toHaveBeenCalledTimes(4);
  for (const [, init] of fetchMock.mock.calls) expect(init?.headers).toMatchObject(visitor);
});
