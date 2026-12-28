import type {
  FashionMaterial,
  LocalizedText,
  MetalType,
  Money,
  ProductVideo,
  SellerKind,
} from "./api";

/** Sample store pages (#646): backend `az.jeparla.sample.dto`. */

export type SampleImage = { url: string; width: number; height: number };

/** A value the store has not given is null: the page says so, nothing is estimated. */
export type SampleProduct = {
  ref: string;
  name: LocalizedText;
  description: LocalizedText;
  categorySlug: string | null;
  metal: MetalType | null;
  material: FashionMaterial | null;
  fineness: number | null;
  weightGrams: string | null;
  size: string | null;
  price: Money | null;
  postUrl: string | null;
  postDate: string | null;
  images: SampleImage[];
  video: ProductVideo | null;
};

export type SampleStore = {
  slug: string;
  name: string;
  city: string | null;
  address: string | null;
  instagram: string;
  instagramUrl: string;
  /** The number of its public Instagram page, E.164; null when the page has none. */
  whatsapp: string | null;
  sellerKind: SellerKind;
  description: LocalizedText;
  /** An approved store took the page over: `products` are those it has not finished yet (#662). */
  joined?: boolean;
  products: SampleProduct[];
};

/** GET /search/samples: a product of a prepared page that a search finds. */
export type SampleMatch = { store: string; ref: string };

/** What a take-over link opens in the chat. */
export type SampleInvite = {
  slug: string;
  name: string;
  sellerKind: SellerKind;
  city: string | null;
  address: string | null;
  /** Masked: "+994 50 *** ** 33". */
  whatsapp: string | null;
  productCount: number;
};

export type SampleRequestKind = "OWNER" | "REMOVE";

export type AdminSampleStore = {
  id: number;
  status: "DRAFT" | "OPEN" | "HIDDEN";
  whatsapp: string | null;
  page: SampleStore;
  /** Every product, also those the page leaves out. */
  products: {
    id: number;
    ref: string;
    name: LocalizedText;
    image: string | null;
    hiddenBy: "ADMIN" | "WAITING" | null;
  }[];
  linkExpiresAt: string | null;
  claim: {
    storeId: number | null;
    storeName: string | null;
    storeStatus: "PENDING" | "APPROVED" | "REJECTED" | "BLOCKED" | null;
    phone: string | null;
    whatsapp: string | null;
    samePhone: boolean | null;
    claimedAt: string;
  } | null;
  requests: {
    id: number;
    kind: SampleRequestKind;
    phone: string;
    note: string | null;
    createdAt: string;
  }[];
};

export type SampleProblem = { ref: string | null; field: string; code: string };

export type SampleImportResult = {
  dryRun: boolean;
  stores: {
    slug: string | null;
    name: string | null;
    state: "NEW" | "CHANGED" | "SAME" | "CLAIMED" | "FAILED";
    products: number;
    productsNew: number;
    productsChanged: number;
    /** On the page already, and waiting for a photo again. */
    productsHidden: number;
    photosToUpload: number;
    videosToUpload: number;
    gaps: { metal: number; fineness: number; weight: number; price: number };
    errors: SampleProblem[];
    missing: { productId: number; sha256: string; position: number; aiGenerated: boolean }[];
    missingVideos: { productId: number; sha256: string; aiGenerated: boolean }[];
  }[];
};
