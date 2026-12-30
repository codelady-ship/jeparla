/**
 * Jeparla API contract (frontend side). The Spring Boot DTOs in
 * backend/src/main/java/az/jeparla/<feature>/dto mirror these names one to one
 * (PLAN 5.2 and 5.5). Change both sides in the same PR.
 *
 * Money and weight are decimal strings ("1248.50", "3.250"), never JS numbers:
 * they come from PostgreSQL NUMERIC / Java BigDecimal and stay exact.
 */

/** Decimal number serialized as a string, e.g. "1248.50". */
export type Decimal = string;
/** ISO 8601 date ("2026-11-03") or date-time ("2026-11-03T10:00:00+04:00"). */
export type IsoDate = string;

export type Currency = "AZN" | "USD" | "EUR";
export type Money = { amount: Decimal; currency: Currency };

export type LocalizedText = { az: string; en: string; ru: string };

export type MetalType = "GOLD" | "SILVER" | "PLATINUM" | "PALLADIUM";
export type PricingMode = "FIXED" | "METAL_LINKED";
/**
 * PRECIOUS: gold, silver, platinum, diamonds (metal, fineness, weight, certificates). FASHION: bijouterie
 * and handmade (#128): no metal and no fineness, a material instead, FIXED prices, no certificates.
 */
export type MaterialKind = "PRECIOUS" | "FASHION";

/**
 * What a store sells (#128): PRECIOUS (gold, silver, platinum, diamonds), FASHION (bijouterie
 * and handmade, not precious metal) or MIXED (both). The store page tells the buyer.
 */
export type SellerKind = "PRECIOUS" | "FASHION" | "MIXED";
export type FashionMaterial =
  | "BEADS"
  | "STAINLESS_STEEL"
  | "TITANIUM"
  | "TUNGSTEN"
  | "ALUMINIUM"
  | "COPPER"
  | "BRASS"
  | "METAL_ALLOY"
  | "SILVER_PLATED"
  | "GOLD_PLATED"
  | "LEATHER"
  | "TEXTILE"
  | "WOOD"
  | "GLASS"
  | "CERAMIC"
  | "RESIN"
  | "NATURAL_STONE"
  | "BRONZE"
  | "CUPRONICKEL"
  | "COBALT_CHROME"
  | "IRON"
  | "ROSE_GOLD_PLATED"
  | "RHODIUM_PLATED"
  | "AGATE"
  | "AMETHYST"
  | "TURQUOISE"
  | "LAPIS_LAZULI"
  | "MALACHITE"
  | "JADE"
  | "ONYX"
  | "QUARTZ"
  | "TIGER_EYE"
  | "HEMATITE"
  | "MOONSTONE"
  | "PEARL"
  | "MOTHER_OF_PEARL"
  | "AMBER"
  | "SHELL"
  | "FAUX_LEATHER"
  | "SILK"
  | "CORD"
  | "CRYSTAL"
  | "FAUX_PEARL"
  | "ENAMEL"
  | "POLYMER_CLAY"
  | "SILICONE"
  | "OTHER";
/** Who a piece is for (#121). */
export type Audience = "WOMEN" | "MEN" | "KIDS" | "UNISEX";
export type StockStatus = "IN_STOCK" | "MADE_TO_ORDER" | "OUT_OF_STOCK";
export type ProductStatus = "DRAFT" | "IN_REVIEW" | "APPROVED" | "RETURNED" | "INACTIVE";

/** Each Jeparla Verified check is separate (PLAN 5.9). */
export type CheckStatus = "NONE" | "PENDING" | "VERIFIED" | "REJECTED";
export type Verification = {
  seller: CheckStatus;
  documents: CheckStatus;
  expertise: CheckStatus;
};

export type Fineness = {
  id: number;
  metal: MetalType;
  /** Parts per thousand: 375, 585, 750, 916, 999, 925 ... */
  value: number;
  label: string;
};

export type Category = {
  id: number;
  slug: string;
  parentId: number | null;
  name: LocalizedText;
  productCount: number;
};

/**
 * An occasion collection (#115): "Nişan", "Toy", "Hədiyyə" ... Sellers tag their products,
 * the admin names and orders the list. Only shown collections come from the public API.
 */
export type OccasionCollection = {
  id: number;
  slug: string;
  name: LocalizedText;
  /** Listed products tagged with it; 0 = an honest empty page, left out of the sitemap. */
  productCount: number;
  /**
   * Card photo: the main photo of one of its newest listed products, never an AI image (the
   * first not used by an earlier collection, else the first); null without one.
   */
  cover: ProductImage | null;
};

export type StoreSummary = {
  id: number;
  slug: string;
  name: string;
  city: string;
  logoUrl: string | null;
  verification: Verification;
  productCount: number;
  /** What the store sells (#128); FASHION and MIXED are shown to the buyer on the card and page. */
  sellerKind: SellerKind;
  /** schema.org openingHours ("Mo-Sa 10:00-20:00"); empty when the store has not filled it in. */
  openingHours: string;
  /** The store's public map point (#116); null until the seller sets it. */
  geo: { lat: Decimal; lng: Decimal } | null;
  /** Kilometres from the `near` point, 0.1 km; only in a list asked with `near`. */
  distanceKm?: Decimal;
  /** What the store says it buys and repairs (#401): its own statement; absent when none. */
  jewelerServices?: JewelerServices;
  /** What its bijouterie is made of (#639); absent when there is none. */
  materials?: FashionMaterial[];
  /**
   * Metals of a PRECIOUS store's products (#741); absent when a store lists none, empty for a prepared page whose
   * products do not name theirs.
   */
  metals?: MetalType[];
  /** Other cities where it has a branch (#485); absent when there is none. */
  branchCities?: string[];
};

/** What a store buys from people, repairs (#401) or makes to order (#464), in the order it is shown. */
export const SERVICE_MATERIALS = ["GOLD", "SILVER", "DIAMOND"] as const;
export type ServiceMaterial = (typeof SERVICE_MATERIALS)[number];

export type JewelerServices = {
  buys: ServiceMaterial[];
  repairs: ServiceMaterial[];
  /** What it makes to order (#464); absent from an older API. */
  makes?: ServiceMaterial[];
  /** Whom to ask about a repair or an order; null when the store does neither. The phone (E.164) is the
   * jeweler's number, or the store's WhatsApp number when it gave no separate one. */
  repairContact: { name: string | null; phone: string } | null;
};

/** GET /api/v1/stores?service= (#401). */
export type JewelerServiceFilter = "REPAIR" | "BUY" | "MAKE";

export type Store = StoreSummary & {
  description: LocalizedText;
  address: string;
  /** E.164, used for the WhatsApp link. */
  whatsapp: string;
  phone: string;
  createdAt: IsoDate;
  /** Day (YYYY-MM-DD, Baku) the store last accepted the seller code (#107); absent if not valid. */
  codeAcceptedOn?: string;
  /** What the store says it offers (#174): its own statement, not a Jeparla guarantee; absent when none. */
  services?: StoreServiceKind[];
  /** The store's return terms in its own words (#174); absent when none. */
  returnPolicy?: string;
  /** Made to order as the store declares it (#108); absent when not declared. */
  madeToOrder?: MadeToOrder | null;
  /** Who sells (#249, ET 5.3), as the seller states it; absent until the seller gives the registered name. */
  seller?: SellerIdentity;
  /** The store's Instagram handle without "@" (#349); absent when the seller gave none. */
  instagram?: string;
  /** Public name of the manager at the main address (#474); absent when none. */
  contactName?: string;
  /** The store's other addresses (#474); absent when none. */
  branches?: StoreBranch[];
};

/** Another address of a store (#474), with the person who answers there. */
export type StoreBranch = {
  name: string | null;
  city: string;
  address: string;
  contactName: string | null;
  /** E.164. */
  phone: string;
  /** The number also answers on WhatsApp. */
  hasWhatsapp: boolean;
};

/** One photo or the video of a store post (#349). */
export type StorePostMedia = {
  id: number;
  url: string;
  contentType: string;
  width: number;
  height: number;
  sizeBytes: number;
  /** Set for the video only. */
  durationMs: number | null;
  /** First frame of a video, captured in the seller's browser; null for photos or when absent. */
  posterUrl: string | null;
};

/**
 * A post on the store profile (#349, GET /api/v1/stores/{slug}/posts): 1 to 10 photos or
 * exactly one video, with an optional short caption. Newest first.
 */
export type StorePost = {
  id: number;
  mediaType: "PHOTO" | "VIDEO";
  caption: string | null;
  /** Generated or edited with AI: shown with a visible label (CLAUDE.md, honesty). */
  aiGenerated: boolean;
  createdAt: string;
  media: StorePostMedia[];
};

export type SellerIdentity = {
  legalName: string;
  legalType: "COMPANY" | "SOLE_TRADER";
  /** Null for a store that applied without a VOEN (#638). */
  taxId: string | null;
};

/** The store's own answer (#108): days only with offered = true. */
export type MadeToOrder = { offered: boolean; days: number | null };

export const STORE_SERVICES = ["RESIZE", "ENGRAVING", "GIFT_WRAP", "DELIVERY", "RETURNS"] as const;
export type StoreServiceKind = (typeof STORE_SERVICES)[number];

/** Sizes of a piece in millimetres (#174); a size the seller did not enter is null. */
export type Dimensions = {
  widthMm: Decimal | null;
  thicknessMm: Decimal | null;
  lengthMm: Decimal | null;
  diameterMm: Decimal | null;
};

export type ProductImage = {
  url: string;
  alt: LocalizedText;
  width: number;
  height: number;
  /** AI-generated or AI-edited images must carry a visible label (CLAUDE.md, honesty). */
  aiGenerated: boolean;
  /**
   * The product shown on an AI model (an approved try-on, V68); absent when not. Only these are
   * offered behind "Modeldə bax": a photoshoot or an AI-edited photo is aiGenerated only.
   */
  onModel?: boolean;
  /**
   * PNG whose alpha says where the model's skin is (#672), for the skin tone slider. Absent without skin, and always
   * for a photo that is not AI-made: it may show a real person.
   */
  skinMask?: string;
};

/**
 * The short clip of a product (#117): MP4 (H.264) or WebM, at most 15 seconds, checked by the API when it was
 * uploaded. The page loads the file only after the buyer presses play; the poster is the cover photo.
 */
export type ProductVideo = {
  url: string;
  contentType: "video/mp4" | "video/webm";
  durationMs: number;
  width: number;
  height: number;
  /** An AI-generated or AI-edited video carries a visible label (CLAUDE.md, honesty). */
  aiGenerated: boolean;
  /** Made by the API from the product's photos (#516), not filmed; absent when false. */
  fromPhotos?: boolean;
};

export type StoneType = "DIAMOND" | "RUBY" | "SAPPHIRE" | "EMERALD" | "PEARL" | "CUBIC_ZIRCONIA";
export type Stone = {
  type: StoneType;
  origin: "NATURAL" | "LAB_GROWN";
  shape: string | null;
  carat: Decimal | null;
  color: string | null;
  clarity: string | null;
  cut: string | null;
  count: number;
  certificateLab: string | null;
  certificateNumber: string | null;
};

/** METAL_LINKED inputs (PLAN 5.10). Absent for FIXED variants. */
export type PricingRule = {
  laborPerGram: Decimal;
  laborFixed: Decimal;
  stonePrice: Decimal;
  markupPercent: Decimal;
  minPrice: Decimal | null;
  maxPrice: Decimal | null;
};

export type Variant = {
  id: number;
  sku: string;
  /** Null for FASHION (#128). */
  fineness: Fineness | null;
  /** A FASHION variant may have no weight. */
  weightGrams: Decimal | null;
  size: string | null;
  price: Money;
  pricingMode: PricingMode;
  pricing: PricingRule | null;
  stockStatus: StockStatus;
  priceUpdatedAt: IsoDate;
  /**
   * How the price is made up (#104), from the backend PricingEngine. The API and the demo mock always
   * send it (the contract compares them); it stays optional for variants built on the client (seller
   * preview), and the product page shows the block without it.
   */
  priceBreakdown?: VariantPriceBreakdown;
};

/** `Variant.priceBreakdown` (#104): only the parts the data holds; a missing part is null, never a guess. */
export type VariantPriceBreakdown = {
  /** Always the variant price (the same value as `Variant.price` and the JSON-LD offer). */
  total: Money;
  metal: {
    value: Money;
    weightGrams: Decimal;
    fineness: number;
    /** AZN per gram of pure metal of the quote, 4 decimals. */
    gramPrice: Money;
    quoteDate: IsoDate;
    source: "CBAR" | "ADMIN";
  } | null;
  labor: { amount: Money; perGram: Money | null; fixed: Money | null } | null;
  /** The seller's stone price: there is no official source. */
  stone: Money | null;
  markup: { percent: Decimal; amount: Money } | null;
  clamped: "MIN" | "MAX" | null;
  pricePerGram: Money | null;
  /** The store's choice (#104): labor and markup as two lines; false or absent: one line. */
  laborSeparate?: boolean;
};

/** What lists, grids and search results need. */
export type ProductSummary = {
  id: number;
  slug: string;
  name: LocalizedText;
  categoryId: number;
  store: Pick<StoreSummary, "id" | "slug" | "name" | "city" | "verification">;
  /** FASHION products (#128) are shown in their own section with a badge, never with a metal price block. */
  materialKind: MaterialKind;
  /** FASHION only. */
  material: FashionMaterial | null;
  /** Null for FASHION (#128). */
  metal: MetalType | null;
  /** Lowest variant price. */
  priceFrom: Money;
  /** The variant priceFrom comes from; the compare button on a card adds this one. */
  defaultVariantId: number;
  pricingMode: PricingMode;
  /** Null for FASHION (#128). */
  fineness: number | null;
  /** A FASHION product may have no weight. */
  weightGrams: Decimal | null;
  images: ProductImage[];
  hasStones: boolean;
  verification: Verification;
  stockStatus: StockStatus;
  publishedAt: IsoDate;
  /** The short clip (#117); the key is absent when the product has none. A card only shows an icon for it. */
  video?: ProductVideo;
};

/** A hallmark or label photo the seller added (#106); not a laboratory assay. */
export type EvidencePhoto = {
  kind: "HALLMARK" | "TAG";
  url: string;
  width: number;
  height: number;
  /** An admin compared it with the product data and found it matching. */
  checked: boolean;
};

export type Product = ProductSummary & {
  description: LocalizedText;
  variants: Variant[];
  stones: Stone[];
  status: ProductStatus;
  /**
   * HALLMARK first; photos an admin rejected are not listed. In the demo data only product 13 has
   * them, which no contract case opens (contract BACKEND_AHEAD).
   */
  evidencePhotos?: EvidencePhoto[];
  /** Sizes in mm (#174); absent when the seller entered none. */
  dimensions?: Dimensions | null;
  /** Up to 5 key features the seller wrote (#174); absent when none. */
  keyFeatures?: string[];
  /**
   * The same design in another metal of the same store (V70), when that product is public too;
   * absent otherwise. The product page shows a Qızıl / Gümüş switch to it.
   */
  metalSibling?: { slug: string; metal: MetalType } | null;
};

/** One column of /compare: comparison is per variant (weight, fineness, price differ). */
export type CompareItem = {
  product: ProductSummary;
  variant: Variant;
  stones: Stone[];
};

export type MetalPrice = {
  metal: MetalType;
  /** Business date of the CBAR quote; weekends keep the last available date. */
  date: IsoDate;
  pricePerOunce: Decimal;
  pricePerGram: Decimal;
  currency: "AZN";
  /** CBAR: the daily bulletin; ADMIN: a manual correction by a Jeparla admin (#150). */
  source: "CBAR" | "ADMIN";
  fetchedAt: IsoDate;
};

/** Currencies a price can be shown in besides AZN (#53); display only. */
export type DisplayCurrency = "USD" | "EUR";

/** CBAR rate of a display currency: AZN per one unit (#53). */
export type ExchangeRate = {
  currency: DisplayCurrency;
  /** CBAR bulletin date. */
  date: IsoDate;
  aznPerUnit: Decimal;
  fetchedAt: IsoDate;
};

/** Spring Data style page. `page` is zero-based. */
export type Page<T> = {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export type ProductSort = "relevance" | "newest" | "price_asc" | "price_desc" | "weight_asc";

/** Listed products of one metal or one bijouterie material (#640); the other one is null. */
export type MaterialCount = {
  metal: MetalType | null;
  material: FashionMaterial | null;
  productCount: number;
};

/** Query params of GET /api/v1/products (PLAN 5.5). */
export type ProductFilters = {
  q?: string;
  category?: string;
  /** Occasion collection slug (#115); unknown or hidden: no products. */
  collection?: string;
  store?: string[];
  metal?: MetalType;
  /** Bijouterie materials (#640); a precious piece has none. */
  material?: FashionMaterial[];
  fineness?: number[];
  minWeight?: Decimal;
  maxWeight?: Decimal;
  minPrice?: Decimal;
  maxPrice?: Decimal;
  verified?: boolean;
  /** Only products with a hallmark photo (#106). */
  hallmarkPhoto?: boolean;
  inStock?: boolean;
  city?: string;
  /** "Bijouterie and handmade" section (FASHION) or precious only (#128). */
  kind?: MaterialKind;
  /** Who the piece is for (#121): WOMEN and MEN also match UNISEX pieces. */
  audience?: Audience;
  /** Diamond filters (PLAN 5.4); match products with at least one such stone. */
  shape?: string[];
  minCarat?: Decimal;
  maxCarat?: Decimal;
  color?: string[];
  clarity?: string[];
  sort?: ProductSort;
  page?: number;
  size?: number;
};

export type SearchType = "all" | "products" | "stores" | "categories";

export type SearchResult = {
  query: string;
  products: Page<ProductSummary>;
  stores: StoreSummary[];
  categories: Category[];
};

/** Grouped autocomplete (PLAN 5.3), up to 5 per group. */
/** GET /api/v1/search/image/status (#163). */
export type ImageSearchStatus = { configured: boolean; maxBytes: number };

/** GET /api/search/image (site route): the status plus the result filter options (#163). */
export type ImageSearchPanelStatus = ImageSearchStatus & {
  /** Top-level categories (subcategories are included by the filter). */
  categories?: Pick<Category, "slug" | "name">[];
  /** Fineness values in parts per thousand, e.g. 585. */
  finenesses?: number[];
};

/** Error codes of POST /api/v1/search/image. */
export const IMAGE_SEARCH_ERRORS = [
  "search.image_not_configured",
  "search.image_size",
  "search.image_type",
  "search.image_unreadable",
  "rate_limited",
] as const;
export type ImageSearchError = (typeof IMAGE_SEARCH_ERRORS)[number];

/** POST /api/v1/search/image: products most similar first (no score, honesty rule). */
export type ImageSearchResult =
  { ok: true; products: ProductSummary[] } | { ok: false; error: ImageSearchError };

export type Suggestions = {
  query: string;
  stores: Pick<StoreSummary, "slug" | "name" | "city">[];
  categories: Pick<Category, "slug" | "name">[];
  products: (Pick<ProductSummary, "slug" | "name" | "material" | "metal" | "fineness"> & {
    /** Null: the buyer asks the store (#646). */
    priceFrom: Money | null;
  })[];
};
