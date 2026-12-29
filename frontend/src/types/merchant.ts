/**
 * Merchant cabinet contract (PLAN 5.5 "Merchant", 5.7). Mirrors the backend DTOs in
 * backend/src/main/java/az/jeparla/merchant/dto. Money and weight stay decimal strings.
 */
import type {
  CheckStatus,
  Decimal,
  FashionMaterial,
  IsoDate,
  LocalizedText,
  MadeToOrder,
  MetalType,
  PricingMode,
  ProductStatus,
  ServiceMaterial,
  StockStatus,
  StoneType,
  StoreServiceKind,
} from "./api";
import type { StorePlan } from "@/lib/store-plan";
import type { MerchantVideo } from "@/lib/merchant/video";
import type { ContactQuestion } from "@/lib/whatsapp";

/** Seller check (PLAN 5.9): only an APPROVED seller can send products to review. */
export type SellerStatus = CheckStatus;

export type JewelerServicesForm = {
  buys: ServiceMaterial[];
  repairs: ServiceMaterial[];
  /** Made to order (#464). */
  makes: ServiceMaterial[];
  /** Public name of the jeweler; "" when none. */
  contactName: string;
  /** Public repair number; "" means the store's WhatsApp number. */
  contactPhone: string;
};

/** One branch in the profile form (#474); an empty name means none. */
export type StoreBranchForm = {
  name: string;
  city: string;
  address: string;
  contactName: string;
  phone: string;
  hasWhatsapp: boolean;
};

export type MerchantStore = {
  id: number;
  /** Backend only: VOEN; null for a store without one (#638). */
  taxId?: string | null;
  slug: string;
  name: string;
  city: string;
  address: string;
  whatsapp: string;
  social: string;
  /** The store's Instagram handle without "@" (#349); "" when none. */
  instagram: string;
  description: string;
  /** schema.org openingHours, e.g. "Mo-Fr 10:00-19:00; Sa 11:00-17:00". */
  openingHours: string;
  /** The store's map point for "near me" (#116); null or absent until the seller sets it. */
  geo?: { lat: Decimal; lng: Decimal } | null;
  sellerStatus: SellerStatus;
  /** Backend only (absent in the sample data): the application and the documents check. */
  status?: "PENDING" | "APPROVED" | "REJECTED" | "BLOCKED";
  statusNote?: string | null;
  documentsStatus?: CheckStatus;
  sellerKind?: SellerKind;
  /** Backend only: the price breakdown shows labor and store share as two lines (#104). */
  splitLaborMarkup?: boolean;
  /** Backend only (#174): the store's own services and return terms. */
  services?: StoreServiceKind[];
  returnPolicy?: string;
  /** Backend only (#108): made to order as the store declares it; null when not declared. */
  madeToOrder?: MadeToOrder | null;
  /** Backend only (#249): the registered name for the store page; empty when not provided. */
  legalName?: string;
  /** Backend only (#401): what the store buys and repairs, with the public repair contact. */
  jewelerServices?: JewelerServicesForm;
  /** Backend only (#474): the manager at the main address and the store's other addresses. */
  contactName?: string;
  branches?: StoreBranchForm[];
  /** Backend only: seller code of conduct version to accept (#107) and the last acceptance. */
  codeVersion?: number;
  codeAcceptedAt?: string | null;
  /** A year after the acceptance; after it products cannot go to review. */
  codeValidUntil?: string | null;
  /** Backend only (#301): the seller closed the cabinet guide, on any device. */
  guideDismissed?: boolean;
  /** Plan, the last day of its period and the open PREMIUM request (#397); absent on an older API. */
  plan?: StorePlan;
  planEndsOn?: string;
  planRequestedAt?: IsoDate | null;
  /** The seller's answer about videos on Jeparla's pages (#611); null when never told, absent in the sample data. */
  videoSharing?: VideoSharing | null;
};

/** TOLD: read the notice and did not object. DECLINED: does not want it. */
export type VideoSharing = "TOLD" | "DECLINED";

export type MerchantDashboard = {
  /** Last 30 days; null while views are not counted (never an invented number). */
  views: number | null;
  whatsappClicks: number;
  /** The same clicks per ready question (#111); absent in the sample data (no invented split). */
  whatsappClicksByQuestion?: Record<ContactQuestion, number>;
  counts: Record<ProductStatus, number>;
  /** AI Studio results of the store waiting for the seller's approval (#316); absent in the sample data. */
  aiReviewCount?: number;
};

/** GET /merchant/store/intake (V79): what of the uploads waits for the Jeparla team. */
export type MerchantIntake = {
  /** Original photos of the store; AI images are not counted. */
  photoCount: number;
  photos: number;
  products: number;
  /** When the longest waiting upload came; null when nothing waits. */
  waitingSince: IsoDate | null;
  /** 24 hours after `waitingSince`. */
  readyBy: IsoDate | null;
  overdue: boolean;
  /** After 30 photos, when a support phone is configured: what to write and where. */
  speedUp: { phone: string; display: string; text: string } | null;
};

/** One row of /merchant/products. */
export type MerchantProductRow = {
  id: number;
  slug: string;
  name: LocalizedText;
  imageUrl: string | null;
  categoryId: number;
  status: ProductStatus;
  priceFrom: Decimal | null;
  variantCount: number;
  views: number | null;
  updatedAt: IsoDate;
  /** Backend only: bijouterie (FASHION) needs no documents. */
  materialKind?: "PRECIOUS" | "FASHION";
  /** Admin note when the product came back (RETURNED). */
  reviewNote: string | null;
  /** AI Studio results of this product waiting for approval (#316); backend only. */
  aiReviewCount?: number;
  /** When it last went to review. */
  submittedAt?: IsoDate | null;
  /** A DRAFT sent to review while the store is being checked (V79). */
  reviewRequestedAt?: IsoDate | null;
};

/** Who a piece is for (#121): picks the AI model of an on-model image. */
export const PRODUCT_AUDIENCES = ["UNISEX", "WOMEN", "MEN", "KIDS"] as const;
export type ProductAudience = (typeof PRODUCT_AUDIENCES)[number];

export type ProductImageInput = {
  id: string;
  /** Uploaded URL, or a downscaled data: URL while the backend does not exist. */
  url: string;
  name: string;
  /** Made or changed with AI (#501): sent with the upload, labelled in the catalog. */
  aiGenerated?: boolean;
};

export type VariantInput = {
  key: string;
  size: string;
  weightGrams: string;
  price: string;
  stockStatus: StockStatus;
  /** The stored METAL_LINKED rule of this size (#530); absent for a new or FIXED one. */
  rule?: PricingInput;
  /** The stored fineness id when it is not the product's (#530). */
  fineness?: string;
};

export type StoneInput = {
  key: string;
  type: StoneType | "";
  origin: "NATURAL" | "LAB_GROWN";
  carat: string;
  count: string;
  certificateLab: string;
  certificateNumber: string;
};

/** METAL_LINKED inputs as typed; empty min/max means no limit. */
export type PricingInput = {
  laborPerGram: string;
  laborFixed: string;
  stonePrice: string;
  markupPercent: string;
  minPrice: string;
  maxPrice: string;
};

/** Hallmark (fineness stamp) and label photos of a product (#106). */
export const EVIDENCE_KINDS = ["HALLMARK", "TAG"] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export type EvidenceInput = {
  /** Stored URL, or a downscaled data: URL that is uploaded when the form is saved. */
  url: string;
  /** Stored photos only: PENDING until an admin compared it with the product data. */
  status?: CheckStatus;
  /** The admin's reason for REJECTED (or an optional note). */
  checkNote?: string | null;
};

/** PRECIOUS: gold, silver, platinum (documents, fineness). FASHION: bijouterie (#128). */
export type MaterialKind = "PRECIOUS" | "FASHION";

/** Main material of a bijouterie product; values of backend `FashionMaterial`. */
export const FASHION_MATERIALS = [
  "BEADS",
  "STAINLESS_STEEL",
  "TITANIUM",
  "TUNGSTEN",
  "ALUMINIUM",
  "COPPER",
  "BRASS",
  "METAL_ALLOY",
  "SILVER_PLATED",
  "GOLD_PLATED",
  "LEATHER",
  "TEXTILE",
  "WOOD",
  "GLASS",
  "CERAMIC",
  "RESIN",
  "NATURAL_STONE",
  "BRONZE",
  "CUPRONICKEL",
  "COBALT_CHROME",
  "IRON",
  "ROSE_GOLD_PLATED",
  "RHODIUM_PLATED",
  "AGATE",
  "AMETHYST",
  "TURQUOISE",
  "LAPIS_LAZULI",
  "MALACHITE",
  "JADE",
  "ONYX",
  "QUARTZ",
  "TIGER_EYE",
  "HEMATITE",
  "MOONSTONE",
  "PEARL",
  "MOTHER_OF_PEARL",
  "AMBER",
  "SHELL",
  "FAUX_LEATHER",
  "SILK",
  "CORD",
  "CRYSTAL",
  "FAUX_PEARL",
  "ENAMEL",
  "POLYMER_CLAY",
  "SILICONE",
  "OTHER",
] as const satisfies readonly FashionMaterial[];

/** The materials as people look for them (#640): plated metal and imitations stand apart from the real thing. */
export const MATERIAL_GROUPS = [
  {
    group: "METAL",
    materials: [
      "STAINLESS_STEEL",
      "TITANIUM",
      "TUNGSTEN",
      "ALUMINIUM",
      "COPPER",
      "BRASS",
      "BRONZE",
      "CUPRONICKEL",
      "COBALT_CHROME",
      "IRON",
      "METAL_ALLOY",
    ],
  },
  {
    group: "PLATED",
    materials: ["GOLD_PLATED", "ROSE_GOLD_PLATED", "SILVER_PLATED", "RHODIUM_PLATED"],
  },
  {
    group: "STONE",
    materials: [
      "AGATE",
      "AMETHYST",
      "TURQUOISE",
      "LAPIS_LAZULI",
      "MALACHITE",
      "JADE",
      "ONYX",
      "QUARTZ",
      "TIGER_EYE",
      "HEMATITE",
      "MOONSTONE",
      "NATURAL_STONE",
    ],
  },
  { group: "ORGANIC", materials: ["PEARL", "MOTHER_OF_PEARL", "AMBER", "SHELL", "WOOD"] },
  { group: "FABRIC", materials: ["LEATHER", "FAUX_LEATHER", "TEXTILE", "SILK", "CORD"] },
  {
    group: "MANMADE",
    materials: [
      "GLASS",
      "CRYSTAL",
      "CERAMIC",
      "ENAMEL",
      "RESIN",
      "POLYMER_CLAY",
      "SILICONE",
      "BEADS",
      "FAUX_PEARL",
    ],
  },
  { group: "OTHER", materials: ["OTHER"] },
] as const satisfies readonly { group: string; materials: readonly FashionMaterial[] }[];
export type MaterialGroup = (typeof MATERIAL_GROUPS)[number]["group"];

/** What the store sells (#128): asked in the seller wizard, changeable in the profile. */
export const SELLER_KINDS = ["PRECIOUS", "FASHION", "MIXED"] as const;
export type SellerKind = (typeof SELLER_KINDS)[number];

export const DIMENSION_KEYS = ["widthMm", "thicknessMm", "lengthMm", "diameterMm"] as const;
export type DimensionsInput = Partial<Record<(typeof DIMENSION_KEYS)[number], string>>;

/** What the product form edits; also the body of POST/PUT /api/v1/merchant/products. */
export type ProductInput = {
  images: ProductImageInput[];
  /**
   * Ids of the stored photos the form knows about (#528): only these are deleted when they are
   * missing from `images`, not one added meanwhile, e.g. by AI Studio.
   */
  seenImages?: number[];
  /**
   * AI model of the library (#130) the seller picked to show the piece on (#315): sent with the
   * first photo, the API then queues an on-model image with it. Absent or null: none picked.
   */
  tryOnModelId?: number | null;
  name: string;
  category: string;
  audience: ProductAudience;
  description: string;
  metal: MetalType | "";
  fineness: string;
  /**
   * One mode and rule for the whole product in the form; the API stores them on
   * every variant (PLAN 5.10 prices per variant), each with its own weight. Sizes may have
   * different rules (#530): see lib/merchant/variant-rules.
   */
  pricingMode: PricingMode;
  pricing: PricingInput;
  /** `pricing` as the form opened with it: what differs is what the seller changed (#530). */
  pricingBase?: PricingInput;
  variants: VariantInput[];
  stones: StoneInput[];
  docs: { id: string; name: string; size: number; type: string }[];
  /** Absent in older drafts: the stored product's kind (or PRECIOUS) is kept. */
  materialKind?: MaterialKind;
  /** FASHION only (#128): the main material instead of metal and fineness. */
  material?: FashionMaterial | "";
  /** FASHION only: the seller confirms "this is not a precious metal". */
  notPreciousConfirmed?: boolean;
  /** Sizes in mm as typed (#174), each optional; absent in older drafts. */
  dimensions?: DimensionsInput;
  /** Up to 5 key features (#174), one per line as typed; absent in older drafts. */
  keyFeatures?: string[];
  /** Hallmark and label photos (#106); absent in older drafts. */
  evidence?: Partial<Record<EvidenceKind, EvidenceInput>>;
  /**
   * Occasion collections (#115) by id; absent in older drafts, then the stored tags are kept.
   * May hold hidden ones the product already had: the API keeps those.
   */
  collectionIds?: number[];
};

export type MerchantProduct = {
  id: number;
  status: ProductStatus;
  input: ProductInput;
  /** The short video (#117); it is uploaded on its own, not with the form. */
  video?: MerchantVideo | null;
  /** Shown on the product page only (V79), not edited in the form. */
  submittedAt?: IsoDate | null;
  reviewRequestedAt?: IsoDate | null;
  publishedAt?: IsoDate | null;
  reviewNote?: string | null;
  otherNames?: { en: string | null; ru: string | null };
  aiImageUrls?: string[];
};
