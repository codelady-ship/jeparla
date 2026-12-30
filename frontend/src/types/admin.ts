import type { Role } from "@/lib/auth/session";
import type { MerchantDraft } from "@/lib/merchant/bulk";
import type { MerchantProduct, VideoSharing } from "./merchant";
import type { KeptMessage } from "@/lib/merchant/chat/log";
import type { Stop } from "@/lib/merchant/chat/stop";
import type { PlanPeriod } from "@/lib/store-plan";
import type {
  Category,
  CheckStatus,
  Decimal,
  Fineness,
  IsoDate,
  LocalizedText,
  MetalType,
  Page,
  Money,
  ProductStatus,
  StoreBranch,
} from "./api";

/** Admin panel data (PLAN 5.8). The backend checks the ADMIN role on every call. */

export type StoreStatus = "PENDING" | "APPROVED" | "REJECTED" | "BLOCKED";

export type AdminStore = {
  id: number;
  slug: string;
  name: string;
  city: string;
  owner: string;
  /** Phone or email of the owner. */
  phone: string;
  /** When the store joined. */
  submittedAt: IsoDate;
  status: StoreStatus;
  /** Reason of the last reject or block, shown to the seller. */
  note: string | null;
  /** Not reported by the API yet: null. */
  productCount: number | null;
  /** Street address and the map point the seller set (#116); the admin checks one against the other. */
  address?: string;
  geo?: { lat: string; lng: string } | null;
  /** The manager at the main address and the other addresses (#474), public on the store's page. */
  contactName?: string | null;
  branches?: StoreBranch[];
  /** When an admin placed a legal hold on the store's evidence (#138, #249); null without one, absent in the sample data. */
  legalHoldAt?: IsoDate | null;
  /** VOEN, or null for a store without one (#638); when the seller last changed it (#469). */
  taxId?: string | null;
  taxIdChangedAt?: IsoDate | null;
  /** No admin has confirmed the changed VOEN (#478), and the number it replaced (null: none). */
  taxIdNeedsCheck?: boolean;
  taxIdBefore?: string | null;
  /** The owner account id, for an admin password-reset link (#491). */
  ownerId?: number;
  /** Whether the owner has a verified email; a phone-only seller needs an admin reset link (#491). */
  ownerEmailVerified?: boolean;
  /** When the owner last set their password (#491); the password itself is never shown. */
  passwordChangedAt?: IsoDate;
  /** Whether videos of its pieces may be shared (#611); null: never told, absent in the sample data. */
  videoSharing?: VideoSharing | null;
} & PlanPeriod;

export type ModerationItem = {
  id: number;
  slug: string;
  name: LocalizedText;
  imageUrl: string | null;
  /** The short video (#117) to watch before approving; absent or null when none. */
  videoUrl?: string | null;
  /** Whether any photo of the product is AI-generated (#318): the moderator checks it against the original. */
  hasAiImage?: boolean;
  store: { id: number; name: string };
  /** The API list carries no variant data yet: null. */
  metal: MetalType | null;
  fineness: string | null;
  priceFrom: Money | null;
  submittedAt: IsoDate;
  status: ProductStatus;
  note: string | null;
};

/** Which badge a check grants: seller identity, store documents, product expertise. */
export type CheckKind = "seller" | "documents" | "expertise";
export type DocumentKind = "TAX_ID" | "TRADE_LICENSE" | "ASSAY_CERTIFICATE" | "LAB_REPORT";

export type VerificationDocument = {
  id: string;
  kind: DocumentKind;
  fileName: string;
  /** Page count is not known for a real upload: null. */
  pages: number | null;
};

/** One request; on the real API every uploaded document is its own request (id = document UUID). */
export type VerificationRequest = {
  id: string;
  store: { id: number; name: string; city: string };
  check: CheckKind;
  /** The product an expertise document is for. */
  product?: { id: number; name: string } | null;
  /** Seller check: who the admin is checking (the API has no separate files for it). */
  owner?: { name: string; contact: string | null; taxId: string | null };
  /** Store documents: the store's VOEN now, to compare with the file (#469). */
  taxId?: string | null;
  /** Set when the VOEN changed after the document was sent (#479). */
  taxIdChangedAt?: IsoDate;
  documents: VerificationDocument[];
  submittedAt: IsoDate;
  status: CheckStatus;
  note: string | null;
};

/** A store whose uploads wait for the Jeparla team (V79). */
export type AdminIntake = {
  storeId: number;
  storeName: string;
  storeStatus: StoreStatus;
  sellerStatus: CheckStatus;
  waitingSince: IsoDate;
  lastUploadAt: IsoDate;
  /** 24 hours after `waitingSince`. */
  readyBy: IsoDate;
  overdue: boolean;
  /** Original photos that wait, the single ones among them; AI images are not counted. */
  photos: number;
  products: number;
  singlePhotos: number;
};

export type AdminIntakeDetail = {
  storeId: number;
  storeName: string;
  storeStatus: StoreStatus;
  sellerStatus: CheckStatus;
  /** Null when nothing waits any more. */
  intake: AdminIntake | null;
  products: MerchantProduct[];
  /** Photos without a product yet, newest first; links live 15 minutes. */
  singlePhotos: MerchantDraft[];
  /** Whether videos of its pieces may be shared (#611); null: never told, absent in the sample data. */
  videoSharing?: VideoSharing | null;
};

export type AdminOverview = {
  /** Stores in the intake queue. */
  intakeStores: number;
  pendingStores: number;
  productsInReview: number;
  pendingChecks: number;
  stores: number;
  liveProducts: number;
  metalPriceDate: IsoDate;
  openReports: number;
  heldPrices: number;
};

// ---------------------------------------------------------------- catalog settings

export type AdminCategory = Category;

export type AdminFineness = Fineness & { productCount: number };

/**
 * An occasion collection in the catalog settings (#115), hidden ones too. productCount counts
 * tagged products that are not deleted, in any status.
 */
export type AdminCollection = {
  id: number;
  slug: string;
  name: LocalizedText;
  sortOrder: number;
  active: boolean;
  productCount: number;
};

/** A holiday stores are reminded of a week before (#360); yearly: the same day every year. */
export type AdminHoliday = {
  id: number;
  name: LocalizedText;
  day: string;
  yearly: boolean;
  active: boolean;
};

/** Search treats the two words as the same query, in both directions (PLAN 5.4). */
export type SynonymPair = {
  id: number;
  term: string;
  synonym: string;
};

// ---------------------------------------------------------------- users

export type AdminUser = {
  id: number;
  name: string;
  /** A seller can sign up with a phone only: then email is null. */
  email: string | null;
  phone: string | null;
  role: Role;
  status: UserStatus;
  /** The store a MERCHANT owns, if any. */
  storeName: string | null;
  createdAt: IsoDate;
};

export type UserStatus = "ACTIVE" | "BLOCKED";

// ---------------------------------------------------------------- complaints

export type ReportStatus = "OPEN" | "RESOLVED" | "DISMISSED";
export type ReportReason = "WRONG_PRICE" | "WRONG_INFO" | "FAKE" | "OFFENSIVE" | "OTHER";

/** A buyer's complaint about a product or a whole store. */
export type ProductReport = {
  id: number;
  /** Null for a complaint about the store itself. */
  product: { id: number; slug: string; name: LocalizedText } | null;
  store: { id: number; slug?: string; name: string };
  reason: ReportReason;
  message: string;
  createdAt: IsoDate;
  status: ReportStatus;
  note: string | null;
};

// ---------------------------------------------------------------- audit log

export type AuditTarget =
  | "STORE"
  | "PRODUCT"
  | "CHECK"
  | "DOCUMENT"
  | "USER"
  | "CATALOG"
  | "PRICE"
  | "REPORT"
  | "SAMPLE_STORE"
  | "TEAM_CHAT";

export type AuditEntry = {
  id: number;
  at: IsoDate;
  actor: string;
  target: AuditTarget;
  targetName: string;
  /** Demo: a key under Admin.auditAction. API: its action code (Admin.auditCode), e.g. STORE_APPROVED. */
  action: AuditAction | string;
  reason: string | null;
  /** Only for a changed VOEN (#479); null = none. */
  taxId?: { from: string | null; to: string | null };
};

export type AuditAction =
  | "approve"
  | "reject"
  | "block"
  | "unblock"
  | "return"
  | "deactivate"
  | "verify"
  | "roleChange"
  | "create"
  | "delete"
  | "resolve"
  | "dismiss"
  | "accept"
  | "discard"
  | "override";

// ---------------------------------------------------------------- metal prices

export type QuoteStatus = "HELD" | "APPLIED" | "DISCARDED";

/** A CBAR quote that moved more than the sanity limit and waits for an admin (PLAN 5.10). */
export type HeldQuote = {
  date: IsoDate;
  pricePerOunce: Decimal;
  /** Percent change against the price in use, one decimal. */
  change: Decimal;
  status: QuoteStatus;
};

export type AdminMetalPrice = {
  metal: MetalType;
  date: IsoDate;
  pricePerOunce: Decimal;
  pricePerGram: Decimal;
  previousPerOunce: Decimal;
  /** Percent change against the previous business day, one decimal. */
  change: Decimal;
  /** CBAR, or ADMIN after a manual override. */
  source: "CBAR" | "ADMIN";
  held: HeldQuote | null;
};

/** GET /admin/chats (#632): one store that wrote in the product chat. */
export type AdminChat = {
  storeId: number;
  storeName: string;
  storeStatus: StoreStatus;
  /** When the seller last wrote, and what. */
  lastAt: string;
  lastText: string | null;
  messages: number;
  /** Products sent to review from the chat, and those not finished. */
  sent: number;
  unfinished: number;
  stop: Stop | null;
};

export type AdminChatDetail = {
  chat: AdminChat;
  messages: Page<KeptMessage>;
  /** Private 15-minute links by photo key. */
  photos: Record<string, string>;
};

export type AdminSellerWithoutStore = {
  userId: number;
  name: string;
  contact: string | null;
  createdAt: string;
};
