import { render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formats } from "@/i18n/formats";
import { PRODUCTS } from "@/lib/api/mock/fixtures";
import { cart } from "@/lib/cart/list";
import { compare, favorites } from "@/lib/saved-list";
import az from "../../../messages/az.json";
import { CartView } from "../cart/cart-view";
import { CompareView } from "./compare-view";
import { FavoritesView } from "./favorites-view";
import { SavedCount } from "./saved-count";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, prefetch: _p, ...rest }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a href={String(href)} {...rest} />
  ),
}));

const answer = vi.fn<(ids: number[]) => Response>();

function show(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="az" messages={az} formats={formats} timeZone="Asia/Baku">
      {ui}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  for (const list of [cart, favorites, compare]) list.clear();
  answer.mockReset();
  vi.stubGlobal("fetch", async (url: string) =>
    url.includes("ids=") ? answer(url.split("ids=")[1].split(",").map(Number)) : Response.json([]),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("products no longer on sale (#546)", () => {
  it("leave the comparison, so a new product fits again", async () => {
    compare.replace([91, 92, 93, 94]);
    expect(compare.toggle(95)).toBe("full");
    answer.mockReturnValue(Response.json([]));
    show(<CompareView />);
    expect(await screen.findByRole("status")).toHaveTextContent("4 məhsul artıq satışda deyil");
    expect(compare.get()).toEqual([]);
    expect(compare.toggle(95)).toBe(true);
  });

  it.each([
    ["cart", cart, <CartView key="v" />],
    ["favorites", favorites, <FavoritesView key="v" />],
  ] as const)("leave the %s and its count in the header", async (name, list, view) => {
    list.replace([901, 902]);
    answer.mockReturnValue(Response.json([]));
    show(
      <>
        <p data-testid="badge">
          <SavedCount list={name} />
        </p>
        {view}
      </>,
    );
    expect(screen.getByTestId("badge")).toHaveTextContent("2");
    expect(await screen.findByRole("status")).toHaveTextContent("2 məhsul artıq satışda deyil");
    await waitFor(() => expect(screen.getByTestId("badge")).toBeEmptyDOMElement());
  });

  it("keep the products that are still on sale", async () => {
    const product = PRODUCTS.find((p) => p.status === "APPROVED")!;
    favorites.replace([product.id, 901]);
    answer.mockImplementation(() => Response.json([product]));
    show(<FavoritesView />);
    expect(await screen.findByRole("article")).toHaveTextContent(product.name.az);
    expect(favorites.get()).toEqual([product.id]);
  });

  it("stay in the list when the call fails", async () => {
    favorites.replace([901]);
    answer.mockReturnValue(new Response(null, { status: 503 }));
    show(<FavoritesView />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(favorites.get()).toEqual([901]);
  });
});
