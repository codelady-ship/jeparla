import type {
  FashionMaterial,
  LocalizedText,
  MetalType,
  Money,
  ProductVideo,
  SellerKind,
} from "./api";

/** Sample store pages (#646): backend `az.jeparla.sample.dto`. */

export type SampleImage = {
  url: string;
  width: number;
  height: number;
  /** Where the AI model's skin is (#742), for the skin tone slider; absent without one. */
  skinMask?: string;
};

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
  /** Null for a store whose own catalog names no page. */
  instagram: string | null;
  instagramUrl: string | null;
  /** The number of its public Instagram page, E.164; null when the page has none. */
  whatsapp: string | null;
  sellerKind: SellerKind;
  description: LocalizedText;
  /** An approved store took the page over: `products` are those it has not finished yet (#662). */
  joined?: boolean;
  /** As the store announces them: "Mo-Sa 10:00-18:00", or only the time; absent when not known. */
  openingHours?: string;
  products: SampleProduct[];
};

/** GET /search/samples: a product of a prepared page that a search finds. */
export type FoundSample = { store: string; ref: string };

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
  products: InvitedProduct[];
};

/** A product the link brings, also one that is not on the page; what is not known is null (#735). */
export type InvitedProduct = Pick<
  SampleProduct,
  | "ref"
  | "name"
  | "categorySlug"
  | "metal"
  | "material"
  | "fineness"
  | "weightGrams"
  | "size"
  | "price"
> & {
  image: SampleImage | null;
  /** The store's own photo is there; without one the chat asks for it. */
  ownPhoto: boolean;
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

type Cells<K extends string> = Record<K, string | null>;
type SampleFileCell = { sha256: string; aiGenerated: boolean };

/** A page in the form of an import: what the server has now. */
export type SampleStoreCells = Cells<
  | "slug"
  | "name"
  | "instagram"
  | "whatsapp"
  | "city"
  | "address"
  | "kind"
  | "descriptionAz"
  | "descriptionEn"
  | "descriptionRu"
  | "openingHours"
> & {
  /** Numbers of the products hidden until they have a photo. */
  waiting?: string[];
  products: (Cells<
    | "ref"
    | "nameAz"
    | "nameEn"
    | "nameRu"
    | "descriptionAz"
    | "descriptionEn"
    | "descriptionRu"
    | "category"
    | "metal"
    | "material"
    | "fineness"
    | "weightGrams"
    | "size"
    | "price"
    | "postUrl"
    | "postDate"
  > & { images: SampleFileCell[]; video: SampleFileCell | null })[];
};

/** Whether the store of the admin's files is here already (`SampleMatchDto`). */
export type SampleMatch = {
  state: "NEW" | "SAME" | "UNSURE" | "JOINED_NAME" | "JOINED";
  slug: string;
  /** A free address when the admin says that it is another store. */
  otherSlug: string | null;
  name: string | null;
  id: number | null;
  status: AdminSampleStore["status"] | null;
  page: SampleStoreCells | null;
  products: number[];
};
