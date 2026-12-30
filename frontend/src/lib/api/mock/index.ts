import { haversineKm, parseNear, type LatLng } from "@/lib/geo/near";
import { compareDecimal } from "@/lib/pricing";
import { audienceMatches, METALS } from "@/lib/catalog/filters";
import { matchesQuery } from "@/lib/search/normalize";
import { offersService } from "@/lib/stores/services";
import type {
  Category,
  FashionMaterial,
  Page,
  Product,
  ProductFilters,
  ProductSummary,
  Stone,
  MetalType,
  SellerKind,
} from "@/types/api";
import { modelChoice } from "@/types/ai";
import { FASHION_MATERIALS } from "@/types/merchant";
import type { StoreFacts, StorePreview } from "@/types/share";
import type { JeparlaApi } from "../types";
import { SAMPLE_AI_MODELS } from "./ai";
import { SAMPLE_STORES } from "./samples";
import {
  CATEGORIES,
  FINENESSES,
  EXCHANGE_RATES,
  LATEST_METAL_PRICES,
  METAL_PRICE_HISTORY,
  OCCASIONS,
  PRICE_DATE,
  PRODUCT_OCCASIONS,
  PRODUCTS,
  STORES,
} from "./fixtures";

const hasHallmarkPhoto = (p: Product) =>
  (p.evidencePhotos ?? []).some((e) => e.kind === "HALLMARK");

const share = (count: number, total: number) => ({
  count,
  total,
  percent: total === 0 ? null : Math.floor((count * 100) / total),
});

/** Full calendar months between two dates (the backend counts in Asia/Baku). */
export function fullMonths(from: Date, to: Date): number {
  const months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  return Math.max(0, to.getDate() < from.getDate() ? months - 1 : months);
}

/**
 * Same rules as the backend StoreFactsService, counted from the sample products, so the
 * demo never shows a number that does not follow from its own data. A shown hallmark photo
 * counts (the sample data has no rejected ones: the API does not list those).
 */
export function mockStoreFacts(
  slug: string,
  // The sample data has its own "today" (the demo price date), so pages can be prerendered.
  now = new Date(`${PRICE_DATE}T12:00:00+04:00`),
): StoreFacts | null {
  const store = STORES.find((s) => s.slug === slug);
  if (!store) return null;
  const own = PRODUCTS.filter((p) => p.store.id === store.id);
  // The metal shares are counted over the precious products only (#128).
  const precious =
    store.sellerKind === "FASHION" ? [] : own.filter((p) => p.materialKind === "PRECIOUS");
  const updated = own.map((p) => p.publishedAt).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  return {
    onJeparlaSince: store.createdAt,
    monthsOnJeparla: fullMonths(new Date(store.createdAt), now),
    activeProducts: own.length,
    catalogUpdatedAt: updated ?? null,
    verifiedExpertise: share(
      precious.filter((p) => p.verification.expertise === "VERIFIED").length,
      precious.length,
    ),
    metalLinkedPrice: share(
      precious.filter((p) => p.variants.some((v) => v.pricingMode === "METAL_LINKED")).length,
      precious.length,
    ),
    hallmarkPhoto: share(precious.filter(hasHallmarkPhoto).length, precious.length),
    documents:
      store.sellerKind === "FASHION"
        ? null
        : {
            taxId: store.verification.documents === "VERIFIED",
            tradeLicense: store.verification.documents === "VERIFIED",
          },
  };
}

export function mockStorePreview(slug: string): StorePreview | null {
  const store = STORES.find((s) => s.slug === slug);
  if (!store) return null;
  const own = PRODUCTS.filter((p) => p.store.id === store.id).sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
  );
  return {
    slug: store.slug,
    name: store.name,
    city: store.city,
    verified: store.verification.seller === "VERIFIED",
    verification: store.verification,
    productCount: store.productCount,
    coverImageUrl: own[0]?.images[0]?.url ?? null,
    logoUrl: store.logoUrl,
  };
}

/** Demo only: sample stores have no own location, so "near me" uses the city centre. */
const MOCK_CITY_CENTRES: Record<string, LatLng> = {
  Bakı: { lat: 40.4093, lng: 49.8671 },
  Gəncə: { lat: 40.6828, lng: 46.3606 },
  Sumqayıt: { lat: 40.5897, lng: 49.6686 },
};

/** The main address or a branch is there (#485). */
const inCity = (s: { city: string; branches?: { city: string }[] }, city: string) =>
  s.city === city || !!s.branches?.some((b) => b.city === city);

const DEFAULT_SIZE = 24;
const MAX_SIZE = 96;

function toSummary(p: Product): ProductSummary {
  // Lists carry the summary fields only, as the API's ProductSummaryDto (no product-page extras).
  const {
    description: _d,
    variants: _v,
    stones: _s,
    status: _st,
    evidencePhotos: _e,
    dimensions: _dm,
    keyFeatures: _k,
    ...summary
  } = p;
  return summary;
}

function categoryIds(slug: string): Set<number> {
  const root = CATEGORIES.find((c) => c.slug === slug);
  if (!root) return new Set();
  const ids = new Set([root.id]);
  for (const c of CATEGORIES) if (c.parentId !== null && ids.has(c.parentId)) ids.add(c.id);
  return ids;
}

function productText(p: Product): string {
  const cat = CATEGORIES.find((c) => c.id === p.categoryId);
  return [p.name.az, p.name.en, p.name.ru, p.store.name, cat?.name.az, cat?.name.en, cat?.name.ru]
    .filter(Boolean)
    .join(" ");
}

function categoryText(c: Category): string {
  return `${c.name.az} ${c.name.en} ${c.name.ru}`;
}

function hasDiamondFilter(f: ProductFilters): boolean {
  return Boolean(
    f.shape?.length || f.minCarat || f.maxCarat || f.color?.length || f.clarity?.length,
  );
}

function diamondMatches(s: Stone, f: ProductFilters): boolean {
  if (s.type !== "DIAMOND") return false;
  if (f.shape?.length && !(s.shape && f.shape.includes(s.shape))) return false;
  if (f.color?.length && !(s.color && f.color.includes(s.color))) return false;
  if (f.clarity?.length && !(s.clarity && f.clarity.includes(s.clarity))) return false;
  if (f.minCarat && !(s.carat && compareDecimal(s.carat, f.minCarat) >= 0)) return false;
  if (f.maxCarat && !(s.carat && compareDecimal(s.carat, f.maxCarat) <= 0)) return false;
  return true;
}

function filterProducts(f: ProductFilters): Product[] {
  const cats = f.category ? categoryIds(f.category) : null;
  return PRODUCTS.filter((p) => {
    if (p.status !== "APPROVED") return false;
    if (cats && !cats.has(p.categoryId)) return false;
    if (f.collection && !PRODUCT_OCCASIONS.get(p.id)?.includes(f.collection)) return false;
    if (f.store?.length && !f.store.includes(p.store.slug)) return false;
    if (f.kind && p.materialKind !== f.kind) return false;
    // The demo catalog is UNISEX throughout, as in the backend seed (V42 default).
    if (f.audience && !audienceMatches("UNISEX", f.audience)) return false;
    if (f.metal && p.metal !== f.metal) return false;
    if (f.material?.length && !(p.material && f.material.includes(p.material))) return false;
    if (f.fineness?.length && (p.fineness === null || !f.fineness.includes(p.fineness)))
      return false;
    if (f.minWeight && (!p.weightGrams || compareDecimal(p.weightGrams, f.minWeight) < 0))
      return false;
    if (f.maxWeight && (!p.weightGrams || compareDecimal(p.weightGrams, f.maxWeight) > 0))
      return false;
    if (f.minPrice && compareDecimal(p.priceFrom.amount, f.minPrice) < 0) return false;
    if (f.maxPrice && compareDecimal(p.priceFrom.amount, f.maxPrice) > 0) return false;
    if (f.verified && p.verification.documents !== "VERIFIED") return false;
    // Hallmark photos come from sellers; the demo catalog has one, as in the backend seed.
    if (f.hallmarkPhoto && !hasHallmarkPhoto(p)) return false;
    if (f.inStock && p.stockStatus === "OUT_OF_STOCK") return false;
    if (f.city && !inCity(STORES.find((s) => s.id === p.store.id) ?? p.store, f.city)) return false;
    if (hasDiamondFilter(f) && !p.stones.some((s) => diamondMatches(s, f))) return false;
    if (f.q && !matchesQuery(productText(p), f.q)) return false;
    return true;
  });
}

function sortProducts(items: Product[], sort: ProductFilters["sort"]): Product[] {
  const out = [...items];
  switch (sort) {
    case "price_asc":
      return out.sort((a, b) => compareDecimal(a.priceFrom.amount, b.priceFrom.amount));
    case "price_desc":
      return out.sort((a, b) => compareDecimal(b.priceFrom.amount, a.priceFrom.amount));
    case "weight_asc":
      // No weight (some bijouterie) sorts last.
      return out.sort((a, b) =>
        a.weightGrams && b.weightGrams
          ? compareDecimal(a.weightGrams, b.weightGrams)
          : Number(!a.weightGrams) - Number(!b.weightGrams),
      );
    case "newest":
      return out.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id);
    default:
      return out;
  }
}

export function paginate<T>(items: T[], page = 0, size = DEFAULT_SIZE): Page<T> {
  const s = Math.min(Math.max(1, size), MAX_SIZE);
  const p = Math.max(0, page);
  return {
    content: items.slice(p * s, p * s + s),
    page: p,
    size: s,
    totalElements: items.length,
    totalPages: Math.ceil(items.length / s),
  };
}

function listProducts(f: ProductFilters = {}): Page<ProductSummary> {
  const sorted = sortProducts(filterProducts(f), f.sort);
  return paginate(sorted.map(toSummary), f.page, f.size);
}

/** What the store's bijouterie (#639) or its precious jewelry (#741) is made of, as the API counts it; no key without any. */
function madeOf(store: { id: number; sellerKind?: SellerKind }): {
  materials?: FashionMaterial[];
  metals?: MetalType[];
} {
  const listed = PRODUCTS.filter((p) => p.store.id === store.id);
  if (store.sellerKind !== "FASHION" && store.sellerKind !== "MIXED") {
    const metals = METALS.filter((m) =>
      listed.some((p) => p.status === "APPROVED" && p.metal === m),
    );
    return metals.length > 0 ? { metals } : {};
  }
  const found = listed.map((p) => p.material);
  const materials = [...new Set(found.filter((m): m is FashionMaterial => m !== null))];
  return materials.length > 0 ? { materials } : {};
}

/** In-memory implementation of the API, used only when NEXT_PUBLIC_USE_MOCK is "true". */
export const mockApi: JeparlaApi = {
  async listProducts(filters) {
    return listProducts(filters);
  },
  async getProductsByIds(ids) {
    const byId = new Map(PRODUCTS.filter((p) => p.status === "APPROVED").map((p) => [p.id, p]));
    return ids.flatMap((id) => {
      const p = byId.get(id);
      return p ? [toSummary(p)] : [];
    });
  },
  async getCompareItems(variantIds) {
    return variantIds.flatMap((vid) => {
      const p = PRODUCTS.find(
        (x) => x.status === "APPROVED" && x.variants.some((v) => v.id === vid),
      );
      const variant = p?.variants.find((v) => v.id === vid);
      return p && variant ? [{ product: toSummary(p), variant, stones: p.stones }] : [];
    });
  },
  async getProduct(slug) {
    return PRODUCTS.find((p) => p.slug === slug && p.status === "APPROVED") ?? null;
  },
  async listCategories() {
    return CATEGORIES;
  },
  async listCollections() {
    return OCCASIONS;
  },
  // The sample data has no real visitors: nothing is invented (#402).
  async listMostWanted() {
    return [];
  },
  async getSiteStats() {
    return { stores: null, customers: null };
  },
  async listAiModels() {
    return SAMPLE_AI_MODELS.map(modelChoice);
  },
  async listPromoStores() {
    return [];
  },
  async listMaterials() {
    const listed = PRODUCTS.filter((p) => p.status === "APPROVED");
    return [
      ...METALS.map((metal) => ({ metal, material: null })),
      ...FASHION_MATERIALS.map((material) => ({ metal: null, material })),
    ]
      .map((m) => ({
        ...m,
        productCount: listed.filter((p) => p.metal === m.metal && p.material === m.material).length,
      }))
      .filter((m) => m.productCount > 0);
  },
  async listFinenesses() {
    return FINENESSES;
  },
  async listSampleStores() {
    return SAMPLE_STORES;
  },
  // No synonyms here: the names are searched instead.
  async searchSamples() {
    return null;
  },
  async listStores(params = {}) {
    const found = STORES.filter(
      (s) =>
        (!params.city || inCity(s, params.city)) &&
        (!params.q || matchesQuery(`${s.name} ${s.city}`, params.q)) &&
        (!params.service || offersService(s, params.service)),
    ).map(
      ({
        description: _d,
        address: _a,
        whatsapp: _w,
        phone: _p,
        createdAt: _c,
        services: _s,
        returnPolicy: _r,
        madeToOrder: _m,
        seller: _sl,
        // On the store's own page only, as in the API.
        contactName: _cn,
        branches = [],
        ...summary
      }) => {
        const cities = [...new Set(branches.map((b) => b.city))].filter((c) => c !== summary.city);
        return {
          ...summary,
          ...madeOf(summary),
          ...(cities.length > 0 && { branchCities: cities }),
        };
      },
    );
    const near = parseNear(params.near);
    if (!near) return found;
    // Same contract as the backend: located stores first, nearest first, with distanceKm.
    const located = found
      .filter((s) => MOCK_CITY_CENTRES[s.city])
      .map((s) => ({ ...s, km: haversineKm(near, MOCK_CITY_CENTRES[s.city]) }))
      .sort((a, b) => a.km - b.km)
      .map(({ km, ...s }) => ({ ...s, distanceKm: km.toFixed(1) }));
    return [...located, ...found.filter((s) => !MOCK_CITY_CENTRES[s.city])];
  },
  async getStore(slug) {
    const store = STORES.find((s) => s.slug === slug);
    return store ? { ...store, ...madeOf(store) } : null;
  },
  async getStoreFacts(slug) {
    return mockStoreFacts(slug);
  },
  async getStorePreview(slug) {
    return mockStorePreview(slug);
  },
  async listStoreProducts(slug, filters = {}) {
    return listProducts({ ...filters, store: [slug] });
  },
  // The sample data has no posts (#349): a made-up post would be a fake store voice.
  async listStorePosts(slug, { page = 0, size = 12 } = {}) {
    if (!STORES.some((s) => s.slug === slug)) return null;
    return { content: [], page, size, totalElements: 0, totalPages: 0 };
  },
  async search(q, type = "all", page = 0) {
    const stores = await this.listStores({ q });
    const categories = CATEGORIES.filter((c) => matchesQuery(categoryText(c), q));
    const products =
      type === "all" || type === "products"
        ? listProducts({ q, page })
        : paginate<ProductSummary>([], page);
    return {
      query: q,
      products,
      stores: type === "all" || type === "stores" ? stores : [],
      categories: type === "all" || type === "categories" ? categories : [],
    };
  },
  // No embedding model is connected (owner decision): exactly what the API answers without one, never
  // sample "similar" products.
  async imageSearchStatus() {
    return { configured: false, maxBytes: 5 * 1024 * 1024 };
  },
  async searchByImage() {
    return { ok: false, error: "search.image_not_configured" };
  },
  async suggest(q) {
    if (!q.trim()) return { query: q, stores: [], categories: [], products: [] };
    const stores = (await this.listStores({ q })).slice(0, 5);
    const categories = CATEGORIES.filter((c) => matchesQuery(categoryText(c), q)).slice(0, 5);
    const products = filterProducts({ q }).slice(0, 5);
    return {
      query: q,
      stores: stores.map(({ slug, name, city }) => ({ slug, name, city })),
      categories: categories.map(({ slug, name }) => ({ slug, name })),
      products: products.map(({ slug, name, priceFrom, material, metal, fineness }) => ({
        slug,
        name,
        priceFrom,
        material,
        metal,
        fineness,
      })),
    };
  },
  async latestMetalPrices() {
    return LATEST_METAL_PRICES;
  },
  async metalPriceHistory(metal, days = 30) {
    return METAL_PRICE_HISTORY.filter((p) => p.metal === metal).slice(-days);
  },
  async latestExchangeRates() {
    return EXCHANGE_RATES;
  },
};
