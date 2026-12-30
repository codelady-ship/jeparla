import type { AdminPrompt } from "@/types/contact-prompts";
import type { AdminSampleStore } from "@/types/sample";
import { userFetch } from "@/lib/auth/backend";
import type { Role } from "@/lib/auth/session";
import type {
  CheckStatus,
  LocalizedText,
  MetalType,
  Money,
  ProductStatus,
  StoreBranch,
} from "@/types/api";
import type {
  AdminCategory,
  AdminChat,
  AdminChatDetail,
  AdminCollection,
  AdminHoliday,
  AdminFineness,
  AdminIntake,
  AdminIntakeDetail,
  AdminMetalPrice,
  AdminSellerWithoutStore,
  AdminStore,
  AdminUser,
  AuditEntry,
  AuditTarget,
  CheckKind,
  DocumentKind,
  ModerationItem,
  ProductReport,
  ReportReason,
  ReportStatus,
  StoreStatus,
  SynonymPair,
  UserStatus,
  VerificationRequest,
} from "@/types/admin";
import type { AdminTeamChatDetail, AdminTeamChatList } from "@/types/team-chat";
import type { PlanPeriod } from "@/lib/store-plan";
import type { AdminInterestRow } from "@/types/interest";
import { toMerchantProduct, type BackendProduct as CabinetProduct } from "@/lib/merchant/backend";
import type { Page as ApiPage } from "@/types/api";
import { PRODUCT_FILTERS } from "@/lib/admin/filter";
import type { AdminApi, ListQuery } from "./admin";
import { ADMIN_PAGE_SIZE } from "./admin-page";
import { ApiError, isNotFound } from "./http";

/** Shapes of /api/v1/admin/* (backend az.jeparla.admin.dto, verification.dto). */

type Page<T> = { content: T[]; totalElements: number };

type BackendStore = {
  id: number;
  slug: string;
  name: string;
  city: string;
  status: StoreStatus;
  statusNote: string | null;
  sellerStatus: CheckStatus;
  taxId: string | null;
  taxIdChangedAt?: string | null;
  taxIdNeedsCheck?: boolean;
  taxIdBefore?: string | null;
  videoSharing?: AdminStore["videoSharing"];
  ownerId: number;
  ownerName: string;
  ownerContact: string | null;
  ownerEmailVerified: boolean;
  passwordChangedAt: string;
  createdAt: string;
  productCount: number;
  address?: string;
  geo?: { lat: string; lng: string } | null;
  contactName?: string | null;
  branches?: StoreBranch[];
  legalHoldAt?: string | null;
} & PlanPeriod;

type BackendProduct = {
  id: number;
  slug: string;
  name: string;
  names: LocalizedText | null;
  storeId: number;
  storeName: string;
  status: ProductStatus;
  metal: MetalType | null;
  reviewNote: string | null;
  submittedAt: string | null;
  publishedAt: string | null;
  priceFrom: Money | null;
  finenessLabel: string | null;
  imageUrl: string | null;
  /** The short video (#117), or null. */
  videoUrl?: string | null;
  /** Any photo AI-generated (#318). */
  hasAiImage?: boolean;
};

export type DocumentStatus = "PENDING" | "VERIFIED" | "REJECTED" | "CHANGES_REQUESTED";

type BackendDocument = {
  id: string;
  storeId: number;
  storeName: string;
  productId: number | null;
  productName: string | null;
  checkKind: "DOCUMENTS" | "EXPERTISE";
  kind: DocumentKind;
  fileName: string;
  status: DocumentStatus;
  rejectReason: string | null;
  reviewNote: string | null;
  createdAt: string;
  /** The store's VOEN now (#469). */
  taxId?: string | null;
  taxIdChangedAt?: string | null;
};

type BackendAudit = {
  id: number;
  actorLabel: string;
  action: string;
  targetType: AuditTarget;
  targetName: string | null;
  targetId: string | null;
  reason: string | null;
  details?: Record<string, unknown> | null;
  createdAt: string;
};

type BackendUser = {
  id: number;
  displayName: string;
  email: string | null;
  phone: string | null;
  roles: Role[];
  status: UserStatus;
  storeName: string | null;
  createdAt: string;
};

type BackendReport = {
  id: number;
  product: { id: number; slug: string; name: LocalizedText } | null;
  store: { id: number; slug: string; name: string };
  reason: ReportReason;
  message: string;
  status: ReportStatus;
  note: string | null;
  createdAt: string;
};

/** Rows per request of the lists that are read whole. */
const LIST_SIZE = 100;

const list = <T>(path: string, query: Record<string, string | number | undefined> = {}) =>
  userFetch<Page<T>>(path, { query: { size: LIST_SIZE, ...query } });

/** One page of a list the API filters, searches and pages. */
async function pageOf<T, R>(
  path: string,
  { page = 0, q }: ListQuery,
  toRow: (row: T) => R,
  filter: Record<string, string | undefined> = {},
): Promise<ApiPage<R>> {
  const found = await userFetch<ApiPage<T>>(path, {
    query: { ...filter, q: q || undefined, page, size: ADMIN_PAGE_SIZE },
  });
  return { ...found, content: found.content.map(toRow) };
}

const total = async (path: string, status: string) =>
  (await userFetch<Page<unknown>>(path, { query: { status, size: 1 } })).totalElements;

const orNull = async <T>(read: Promise<T>): Promise<T | null> => {
  try {
    return await read;
  } catch (e) {
    if (isNotFound(e) || (e instanceof ApiError && e.status === 403)) return null;
    throw e;
  }
};

/** Applications first, then the live stores, then the others. */
const STORE_STATUSES: StoreStatus[] = ["PENDING", "APPROVED", "BLOCKED", "REJECTED"];
const SELLER_STATUSES: CheckStatus[] = ["PENDING", "REJECTED", "VERIFIED"];
const DOCUMENT_STATUSES: DocumentStatus[] = [
  "PENDING",
  "CHANGES_REQUESTED",
  "REJECTED",
  "VERIFIED",
];
const REPORT_STATUSES: ReportStatus[] = ["OPEN", "RESOLVED", "DISMISSED"];
/** What the panel lists: a draft is the seller's own and not sent to anybody. */
const PRODUCT_STATUSES = PRODUCT_FILTERS.filter((s) => s !== "ALL");
/** Up to this many pages of one status (1000 rows). */
const MAX_PAGES = 10;

/**
 * Every row of the given statuses, in their order. The API lists one status at a time and without
 * a parameter only the queue, so each status is asked by its name: one missing here would be
 * missing from every filter of the panel (#397, #524).
 */
async function everyStatus<T>(
  path: string,
  statuses: readonly string[],
  param = "status",
): Promise<T[]> {
  const perStatus = await Promise.all(
    statuses.map(async (status) => {
      const first = await list<T>(path, { [param]: status });
      const pages = Math.min(Math.ceil(first.totalElements / LIST_SIZE), MAX_PAGES);
      const rest = await Promise.all(
        Array.from({ length: Math.max(pages - 1, 0) }, (_, i) =>
          list<T>(path, { [param]: status, page: i + 1 }),
        ),
      );
      return [first, ...rest].flatMap((p) => p.content);
    }),
  );
  return perStatus.flat();
}

export const toAdminStore = (s: BackendStore): AdminStore => ({
  id: s.id,
  slug: s.slug,
  name: s.name,
  city: s.city,
  owner: s.ownerName,
  phone: s.ownerContact ?? "",
  ownerId: s.ownerId,
  ownerEmailVerified: s.ownerEmailVerified,
  passwordChangedAt: s.passwordChangedAt,
  submittedAt: s.createdAt,
  status: s.status,
  note: s.statusNote,
  productCount: s.productCount ?? null,
  address: s.address,
  geo: s.geo ?? null,
  contactName: s.contactName ?? null,
  branches: s.branches ?? [],
  legalHoldAt: s.legalHoldAt ?? null,
  taxId: s.taxId,
  taxIdChangedAt: s.taxIdChangedAt ?? null,
  taxIdNeedsCheck: s.taxIdNeedsCheck ?? false,
  taxIdBefore: s.taxIdBefore ?? null,
  plan: s.plan,
  planEndsOn: s.planEndsOn,
  planRequestedAt: s.planRequestedAt ?? null,
  videoSharing: s.videoSharing ?? null,
});

export const toModerationItem = (p: BackendProduct): ModerationItem => ({
  id: p.id,
  slug: p.slug,
  name: p.names ?? { az: p.name, en: p.name, ru: p.name },
  imageUrl: p.imageUrl ?? null,
  videoUrl: p.videoUrl ?? null,
  hasAiImage: p.hasAiImage ?? false,
  store: { id: p.storeId, name: p.storeName },
  metal: p.metal ?? null,
  fineness: p.finenessLabel ?? null,
  priceFrom: p.priceFrom ?? null,
  submittedAt: p.submittedAt ?? p.publishedAt ?? "",
  status: p.status,
  note: p.reviewNote,
});

/** A returned document is shown as returned; the seller uploads a new one. */
export const CHECK_OF: Record<DocumentStatus, CheckStatus> = {
  PENDING: "PENDING",
  VERIFIED: "VERIFIED",
  REJECTED: "REJECTED",
  CHANGES_REQUESTED: "REJECTED",
};

const KIND_OF: Record<BackendDocument["checkKind"], CheckKind> = {
  DOCUMENTS: "documents",
  EXPERTISE: "expertise",
};

export const toVerification = (d: BackendDocument): VerificationRequest => ({
  id: d.id,
  store: { id: d.storeId, name: d.storeName, city: "" },
  check: KIND_OF[d.checkKind],
  product: d.productId ? { id: d.productId, name: d.productName ?? "" } : null,
  // An expertise document is about the product: no VOEN belongs to its row, not even "none".
  ...(d.checkKind === "DOCUMENTS" && { taxId: d.taxId ?? null }),
  // Back in the queue because the number changed after it was sent (#479).
  ...(d.checkKind === "DOCUMENTS" &&
    d.status === "PENDING" &&
    d.taxIdChangedAt &&
    d.taxIdChangedAt > d.createdAt && { taxIdChangedAt: d.taxIdChangedAt }),
  documents: [{ id: d.id, kind: d.kind, fileName: d.fileName, pages: null }],
  submittedAt: d.createdAt,
  status: CHECK_OF[d.status],
  note: d.reviewNote,
});

/** Seller-check requests are stores; their id is "s" + store id, documents are separate rows. */
export const SELLER_CHECK_PREFIX = "s";

export const toSellerCheck = (s: BackendStore): VerificationRequest => ({
  id: `${SELLER_CHECK_PREFIX}${s.id}`,
  store: { id: s.id, name: s.name, city: s.city },
  check: "seller",
  owner: { name: s.ownerName, contact: s.ownerContact, taxId: s.taxId },
  documents: [],
  submittedAt: s.createdAt,
  status: s.sellerStatus,
  note: null,
});

const digits = (value: unknown) => (typeof value === "string" ? value : null);

/** The old and the new VOEN of a change (#479). */
const taxIdChange = (details: BackendAudit["details"]) => ({
  from: digits(details?.from),
  to: digits(details?.to),
});

export const toAuditEntry = (a: BackendAudit): AuditEntry => ({
  id: a.id,
  at: a.createdAt,
  actor: a.actorLabel,
  target: a.targetType,
  targetName: a.targetName ?? a.targetId ?? "",
  action: a.action,
  reason: a.reason,
  ...(a.action === "STORE_TAX_ID_CHANGED" && { taxId: taxIdChange(a.details) }),
});

/** The API sorts the roles by name, so an admin is ADMIN first, a seller MERCHANT. */
export const toAdminUser = (u: BackendUser): AdminUser => ({
  id: u.id,
  name: u.displayName,
  email: u.email,
  phone: u.phone,
  role: u.roles[0] ?? "USER",
  status: u.status,
  storeName: u.storeName,
  createdAt: u.createdAt,
});

export const toReport = (r: BackendReport): ProductReport => ({
  id: r.id,
  product: r.product,
  store: r.store,
  reason: r.reason,
  message: r.message,
  createdAt: r.createdAt,
  status: r.status,
  note: r.note,
});

/** The admin panel on the real API, read as the signed-in admin (the backend checks the role). */
export const httpAdminApi: AdminApi = {
  async overview() {
    const [
      intakeStores,
      pendingStores,
      productsInReview,
      pendingDocuments,
      pendingSellers,
      stores,
      liveProducts,
      openReports,
      prices,
    ] = await Promise.all([
      userFetch<Page<unknown>>("/admin/intake", { query: { size: 1 } }).then(
        (p) => p.totalElements,
      ),
      total("/admin/stores", "PENDING"),
      total("/admin/products", "IN_REVIEW"),
      total("/admin/documents", "PENDING"),
      userFetch<Page<unknown>>("/admin/stores", {
        query: { sellerStatus: "PENDING", size: 1 },
      }).then((p) => p.totalElements),
      total("/admin/stores", "APPROVED"),
      total("/admin/products", "APPROVED"),
      total("/admin/reports", "OPEN"),
      userFetch<AdminMetalPrice[]>("/admin/metal-prices"),
    ]);
    return {
      intakeStores,
      pendingStores,
      productsInReview,
      pendingChecks: pendingDocuments + pendingSellers,
      stores,
      liveProducts,
      metalPriceDate: prices[0]?.date ?? "",
      openReports,
      heldPrices: prices.filter((p) => p.held?.status === "HELD").length,
    };
  },
  async stores() {
    return (await everyStatus<BackendStore>("/admin/stores", STORE_STATUSES)).map(toAdminStore);
  },
  sampleStores: () => userFetch<AdminSampleStore[]>("/admin/sample-stores"),
  async taxIdChecks() {
    const found = await userFetch<Page<unknown>>("/admin/stores/tax-id-checks", {
      query: { size: 1 },
    });
    return found.totalElements;
  },
  async store(id) {
    const s = await orNull(userFetch<BackendStore>(`/admin/stores/${id}`));
    return s && toAdminStore(s);
  },
  products: ({ status, ...query }) =>
    pageOf<BackendProduct, ModerationItem>("/admin/products", query, toModerationItem, {
      // "All" names every status the panel shows: without one the API answers with the queue only.
      status: status === "ALL" ? PRODUCT_STATUSES.join(",") : status,
    }),
  async verifications() {
    const [sellers, documents] = await Promise.all([
      everyStatus<BackendStore>("/admin/stores", SELLER_STATUSES, "sellerStatus"),
      everyStatus<BackendDocument>("/admin/documents", DOCUMENT_STATUSES),
    ]);
    return [...sellers.map(toSellerCheck), ...documents.map(toVerification)];
  },
  async verification(id) {
    if (id.startsWith(SELLER_CHECK_PREFIX)) {
      const s = await orNull(userFetch<BackendStore>(`/admin/stores/${id.slice(1)}`));
      return s && toSellerCheck(s);
    }
    const d = await orNull(userFetch<BackendDocument>(`/admin/documents/${id}`));
    return d && toVerification(d);
  },
  async categories() {
    return userFetch<AdminCategory[]>("/admin/categories");
  },
  async collections() {
    return userFetch<AdminCollection[]>("/admin/collections");
  },
  async contactPrompts() {
    return userFetch<AdminPrompt[]>("/admin/contact-prompts");
  },
  async holidays() {
    return userFetch<AdminHoliday[]>("/admin/holidays");
  },
  async finenesses() {
    return userFetch<AdminFineness[]>("/admin/finenesses");
  },
  synonyms: (query = {}) =>
    pageOf<SynonymPair, SynonymPair>("/admin/synonyms", query, (pair) => pair),
  users: ({ role, ...query } = {}) =>
    pageOf<BackendUser, AdminUser>("/admin/users", query, toAdminUser, { role }),
  async user(id) {
    const u = await orNull(userFetch<BackendUser>(`/admin/users/${id}`));
    return u && toAdminUser(u);
  },
  async reports() {
    return (await everyStatus<BackendReport>("/admin/reports", REPORT_STATUSES)).map(toReport);
  },
  async report(id) {
    const r = await orNull(userFetch<BackendReport>(`/admin/reports/${id}`));
    return r && toReport(r);
  },
  chats: ({ q, page = 0 }) =>
    userFetch<ApiPage<AdminChat>>("/admin/chats", {
      query: { page, size: ADMIN_PAGE_SIZE, ...(q ? { q } : {}) },
    }),
  chat: (storeId, page) =>
    orNull(userFetch<AdminChatDetail>(`/admin/chats/${storeId}`, { query: { page } })),
  sellersWithoutStore: ({ page = 0 }) =>
    userFetch<ApiPage<AdminSellerWithoutStore>>("/admin/chats/without-store", {
      query: { page, size: ADMIN_PAGE_SIZE },
    }),
  teamChats: ({ q, page = 0, stores }) =>
    userFetch<AdminTeamChatList>("/admin/team-chats", {
      query: { page, size: ADMIN_PAGE_SIZE, ...(q ? { q } : {}), stores },
    }),
  teamChat: (id, page) =>
    orNull(userFetch<AdminTeamChatDetail>(`/admin/team-chats/${id}`, { query: { page } })),
  intake: ({ page, size }) =>
    userFetch<ApiPage<AdminIntake>>("/admin/intake", { query: { page, size } }),
  async intakeStore(storeId, categories) {
    const d = await orNull(
      userFetch<Omit<AdminIntakeDetail, "products"> & { products: CabinetProduct[] }>(
        `/admin/intake/${storeId}`,
      ),
    );
    return d && { ...d, products: d.products.map((p) => toMerchantProduct(p, categories)) };
  },
  interest: ({ days, storeId, page, size }) =>
    userFetch<ApiPage<AdminInterestRow>>("/admin/interest", {
      query: { days, page, size, ...(storeId === null ? {} : { storeId }) },
    }),
  audit: ({ target, ...query }) =>
    pageOf<BackendAudit, AuditEntry>("/admin/audit", query, toAuditEntry, { targetType: target }),
  metalPrices: () => userFetch<AdminMetalPrice[]>("/admin/metal-prices"),
};
