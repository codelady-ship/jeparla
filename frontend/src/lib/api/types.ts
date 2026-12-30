import type { ModelChoice } from "@/types/ai";
import type { PromoStore } from "@/types/promo";
import type {
  Category,
  CompareItem,
  ExchangeRate,
  Fineness,
  ImageSearchResult,
  ImageSearchStatus,
  JewelerServiceFilter,
  MaterialCount,
  MetalPrice,
  MetalType,
  OccasionCollection,
  Page,
  Product,
  ProductFilters,
  ProductSummary,
  SearchResult,
  SearchType,
  Store,
  StorePost,
  StoreSummary,
  Suggestions,
} from "@/types/api";
import type { FoundSample, SampleStore } from "@/types/sample";
import type { StoreFacts, StorePreview } from "@/types/share";

/**
 * Everything pages read goes through this interface. Method names follow the
 * public REST endpoints (PLAN 5.5); the comment on each is the endpoint.
 * `null` means 404.
 */
export interface JeparlaApi {
  /** GET /api/v1/sample-stores (#646): pages prepared for stores that have not joined, with their products. */
  listSampleStores(copy?: "page" | "request"): Promise<SampleStore[]>;
  /** GET /api/v1/search/samples: their products a search finds; null when the API cannot say. */
  searchSamples(q: string): Promise<FoundSample[] | null>;
  /** GET /api/v1/products */
  listProducts(filters?: ProductFilters): Promise<Page<ProductSummary>>;
  /** GET /api/v1/products?ids= (favorites); unknown or hidden ids are left out. */
  getProductsByIds(ids: number[]): Promise<ProductSummary[]>;
  /** GET /api/v1/variants?ids= (compare), in the order asked. */
  getCompareItems(variantIds: number[]): Promise<CompareItem[]>;
  /** GET /api/v1/products/{slug} */
  getProduct(slug: string): Promise<Product | null>;
  /** GET /api/v1/categories */
  listCategories(): Promise<Category[]>;
  /** GET /api/v1/collections (#115): shown occasion collections in the admin order. */
  listCollections(): Promise<OccasionCollection[]>;
  /** GET /api/v1/products/most-wanted (#402): most saves, cart adds and WhatsApp clicks in 30 days. */
  listMostWanted(): Promise<ProductSummary[]>;
  /** GET /api/v1/site-stats (#402): real totals; null below 10 approved stores. */
  getSiteStats(): Promise<{ stores: number | null; customers: number | null }>;
  /** GET /api/v1/ai-models (#582): active AI models a new seller picks from on /sell. */
  listAiModels(): Promise<ModelChoice[]>;
  /** GET /api/v1/promo-stores (#399): stores that take the Jeparla promo code. */
  listPromoStores(): Promise<PromoStore[]>;
  /** GET /api/v1/materials (#640): only metals and materials with listed products. */
  listMaterials(): Promise<MaterialCount[]>;
  /** GET /api/v1/finenesses */
  listFinenesses(): Promise<Fineness[]>;
  /**
   * GET /api/v1/stores. With `near` ("lat,lng"), stores with a location come first,
   * nearest first, with `distanceKm`; the rest follow in the usual order.
   */
  listStores(params?: {
    q?: string;
    city?: string;
    near?: string;
    /** Stores that say they repair jewelry or buy gold, silver or diamonds (#401). */
    service?: JewelerServiceFilter;
  }): Promise<StoreSummary[]>;
  /** GET /api/v1/stores/{slug} */
  getStore(slug: string): Promise<Store | null>;
  /** GET /api/v1/stores/{slug}/facts (#108): measured trust facts; null when the store is not public. */
  getStoreFacts(slug: string): Promise<StoreFacts | null>;
  /** GET /api/v1/stores/{slug}/preview (#100): what a link preview shows. */
  getStorePreview(slug: string): Promise<StorePreview | null>;
  /** GET /api/v1/stores/{slug}/products */
  listStoreProducts(slug: string, filters?: ProductFilters): Promise<Page<ProductSummary>>;
  /** GET /api/v1/stores/{slug}/posts (#349): the store's posts, newest first; null when the store is not public. */
  listStorePosts(
    slug: string,
    params?: { page?: number; size?: number },
  ): Promise<Page<StorePost> | null>;
  /** GET /api/v1/search */
  search(q: string, type?: SearchType, page?: number): Promise<SearchResult>;
  /** GET /api/v1/search/suggest */
  suggest(q: string): Promise<Suggestions>;
  /** GET /api/v1/search/image/status (#163) */
  imageSearchStatus(): Promise<ImageSearchStatus>;
  /** POST /api/v1/search/image (#163): the photo is never stored. */
  searchByImage(image: Blob, filters?: [string, string][]): Promise<ImageSearchResult>;
  /** GET /api/v1/metal-prices/latest */
  latestMetalPrices(): Promise<MetalPrice[]>;
  /** GET /api/v1/metal-prices/history */
  metalPriceHistory(metal: MetalType, days?: number): Promise<MetalPrice[]>;
  /** GET /api/v1/exchange-rates/latest */
  latestExchangeRates(): Promise<ExchangeRate[]>;
}
