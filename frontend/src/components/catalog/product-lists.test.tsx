import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server.browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formats } from "@/i18n/formats";
import { api } from "@/lib/api";
import { listCatalog } from "@/lib/samples/server";
import az from "../../../messages/az.json";
import { SearchResults } from "../search/search-results";
import { StoreProducts } from "../stores/store-products";
import { Catalog } from "./catalog";

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const { default: messages } = await import("../../../messages/az.json");
  return {
    getLocale: async () => "az",
    getMessages: async () => messages,
    getTranslations: async (namespace: "Catalog") =>
      createTranslator({ locale: "az", messages, namespace }),
  };
});
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    scroll: _s,
    prefetch: _p,
    ...rest
  }: ComponentProps<"a"> & Record<string, unknown>) => <a href={String(href)} {...rest} />,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

/** Server components are async: the page as the server renders it. */
async function html(ui: ReactNode): Promise<HTMLElement> {
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="az" messages={az} formats={formats} timeZone="Asia/Baku">
      {ui}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  const root = document.createElement("div");
  root.innerHTML = await new Response(stream).text();
  return root;
}

const query = (sp: Record<string, string>) => Promise.resolve(sp);
const cards = (root: HTMLElement) => root.querySelectorAll("h3").length;
const current = (root: HTMLElement) =>
  root.querySelector(`nav[aria-label="${az.Catalog.pagination}"] [aria-current]`)?.textContent;

afterEach(() => vi.restoreAllMocks());

describe("a page number past the end shows the last page (#548)", () => {
  it("in the catalog", async () => {
    const { totalPages } = await listCatalog({ size: 12 }, await api.listCategories());
    const root = await html(<Catalog searchParams={query({ page: "99" })} />);
    expect(cards(root)).toBeGreaterThan(0);
    expect(root.textContent).not.toContain(az.Catalog.emptyTitle);
    expect(current(root)).toBe(String(totalPages));
  });

  it("on a store page", async () => {
    const root = await html(
      <StoreProducts slug="ayzer-zerger" searchParams={query({ page: "99" })} />,
    );
    expect(cards(root)).toBeGreaterThan(0);
    expect(root.textContent).not.toContain(az.Stores.noProductsTitle);
  });

  it("in the search results", async () => {
    const root = await html(
      <SearchResults tab="products" searchParams={query({ q: "qızıl", page: "99" })} />,
    );
    expect(cards(root)).toBeGreaterThan(0);
  });
});

describe("suggested categories of an empty list (#545)", () => {
  const links = (root: HTMLElement) =>
    [...root.querySelectorAll("a")]
      .map((a) => a.getAttribute("href")!)
      .filter((href) => href.includes("categor"));

  it("open the other category's page from a category page, never an empty one", async () => {
    // A prepared product would keep the emptied category filled.
    vi.spyOn(api, "listSampleStores").mockResolvedValue([]);
    const categories = await api.listCategories();
    const emptied = categories.find((c) => c.slug === "sirgalar")!;
    vi.spyOn(api, "listCategories").mockResolvedValue(
      categories.map((c) => (c === emptied ? { ...c, productCount: 0 } : c)),
    );
    const root = await html(
      <Catalog
        category="uzukler"
        action="/categories/uzukler"
        searchParams={query({ minPrice: "9999999" })}
      />,
    );
    expect(root.textContent).toContain(az.Catalog.emptyTitle);
    const found = links(root).filter((href) => !href.startsWith("/categories/uzukler"));
    expect(found.length).toBeGreaterThan(0);
    for (const href of found) expect(href).toMatch(/^\/categories\/[a-z-]+$/);
    expect(found).not.toContain("/categories/sirgalar");
    expect(links(root).some((href) => href.includes("?category="))).toBe(false);
  });

  it("stay filters on the catalog", async () => {
    const root = await html(<Catalog searchParams={query({ minPrice: "9999999" })} />);
    expect(links(root)).toContain("/products?category=uzukler");
  });
});
