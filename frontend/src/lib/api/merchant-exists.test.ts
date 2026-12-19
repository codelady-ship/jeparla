import { afterEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/auth/session";
import { MERCHANT_PRODUCT_PAGE, merchantProductExists } from "./merchant-exists";

const seller: Session = { name: "Ayzər", email: "merchant@jeparla.az", role: "MERCHANT" };
const fresh: Session = { name: "Yeni", email: "merchant+new@jeparla.az", role: "MERCHANT" };

afterEach(() => vi.unstubAllGlobals());

describe("MERCHANT_PRODUCT_PAGE", () => {
  it("matches only the pages of one product", () => {
    expect("/merchant/products/12".match(MERCHANT_PRODUCT_PAGE)?.[1]).toBe("12");
    expect("/merchant/products/12/edit".match(MERCHANT_PRODUCT_PAGE)?.[1]).toBe("12");
    expect("/merchant/products/99999/ai-studio".match(MERCHANT_PRODUCT_PAGE)?.[1]).toBe("99999");
    expect("/merchant/products/new").not.toMatch(MERCHANT_PRODUCT_PAGE);
    expect("/merchant/products/new/").not.toMatch(MERCHANT_PRODUCT_PAGE);
    expect("/merchant/products").not.toMatch(MERCHANT_PRODUCT_PAGE);
  });
});

describe("merchantProductExists", () => {
  it("knows the demo seller's products in the sample data", async () => {
    expect(await merchantProductExists("9001", { mock: true, session: seller })).toBe(true);
    expect(await merchantProductExists("99999", { mock: true, session: seller })).toBe(false);
    expect(await merchantProductExists("9001", { mock: true, session: fresh })).toBe(false);
    expect(await merchantProductExists("abc", { mock: true, session: seller })).toBe(false);
  });

  it("asks the API with the access token: 404 and 403 are no, anything else lets the page through", async () => {
    const answer = async (status: number) => {
      const fetch = vi.fn(async () => new Response("{}", { status }));
      vi.stubGlobal("fetch", fetch);
      const exists = await merchantProductExists("7", {
        mock: false,
        session: seller,
        accessToken: "t0k",
      });
      const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toMatch(/\/api\/v1\/merchant\/products\/7$/);
      expect(init.headers).toMatchObject({ Authorization: "Bearer t0k" });
      return exists;
    };
    expect(await answer(200)).toBe(true);
    expect(await answer(404)).toBe(false);
    expect(await answer(403)).toBe(false);
    expect(await answer(401)).toBe(true);
    expect(await answer(503)).toBe(true);
  });

  it("lets the page through when the API is down or there is no token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("down");
      }),
    );
    expect(
      await merchantProductExists("7", { mock: false, session: seller, accessToken: "t" }),
    ).toBe(true);
    expect(await merchantProductExists("7", { mock: false, session: seller })).toBe(true);
  });
});
