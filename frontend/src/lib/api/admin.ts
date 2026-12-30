import type { AdminPrompt } from "@/types/contact-prompts";
import { CONTACT_PROMPTS } from "./mock/contact-prompts";
import type { AdminSampleStore } from "@/types/sample";
import { ADMIN_SAMPLES } from "./mock/samples";
import Big from "big.js";
import type { PRODUCT_FILTERS } from "@/lib/admin/filter";
import type { Role } from "@/lib/auth/session";
import { gramPrice, percentChange } from "@/lib/pricing";
import { matchesQuery } from "@/lib/search/normalize";
import { addDays, addMonths, bakuDay, freeEnd, type PlanPeriod } from "@/lib/store-plan";
import type { Category, MetalType, Page, Product, ProductStatus } from "@/types/api";
import type { AdminInterestRow, InterestDays } from "@/types/interest";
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
  AdminOverview,
  AdminSellerWithoutStore,
  AdminStore,
  AdminUser,
  AuditEntry,
  AuditTarget,
  ModerationItem,
  ProductReport,
  SynonymPair,
  VerificationRequest,
} from "@/types/admin";
import { httpAdminApi } from "./admin-http";
import { ADMIN_PAGE_SIZE } from "./admin-page";
import { toInput } from "./merchant";
import type { AdminTeamChatDetail, AdminTeamChatList } from "@/types/team-chat";
import { demoChat, demoWithoutStore } from "./mock/chat-demo";
import { demoTeamChats } from "./mock/team-chat-demo";
import { byInterest, demoInterest } from "./mock/interest";
import { DEMO_STORE, demoProducts } from "./mock/merchant-demo";
import { readyBy } from "@/lib/merchant/intake";
import { USING_MOCK } from "./index";
import {
  CATEGORIES,
  FINENESSES,
  METAL_PRICE_HISTORY,
  OCCASIONS,
  PRICE_DATE,
  PRODUCTS,
  STORES,
} from "./mock/fixtures";

/**
 * Admin panel reads (PLAN 5.8): GET /api/v1/admin/{overview,stores,products,verifications,
 * categories,collections,finenesses,synonyms,users,reports,audit,metal-prices}.
 * Only ADMIN tokens are accepted by the backend; the panel never decides access itself.
 */
export interface AdminApi {
  overview(): Promise<AdminOverview>;
  stores(): Promise<AdminStore[]>;
  store(id: number): Promise<AdminStore | null>;
  /** GET /admin/sample-stores (#646): pages prepared for stores that have not joined. */
  sampleStores(): Promise<AdminSampleStore[]>;
  /** GET /admin/stores/tax-id-checks (#478): how many changed VOENs no admin has confirmed. */
  taxIdChecks(): Promise<number>;
  /** GET /admin/products?status=&q=&page= (#524): one status, or every one the panel lists. */
  products(
    query: ListQuery & { status: (typeof PRODUCT_FILTERS)[number] },
  ): Promise<Page<ModerationItem>>;
  /** Seller checks and documents of every status, the waiting ones first. */
  verifications(): Promise<VerificationRequest[]>;
  verification(id: string): Promise<VerificationRequest | null>;
  categories(): Promise<AdminCategory[]>;
  /** Occasion collections (#115), hidden ones too, in order. */
  collections(): Promise<AdminCollection[]>;
  /** Questions of the guided WhatsApp message (#361), hidden ones too. */
  contactPrompts(): Promise<AdminPrompt[]>;
  /** Holidays stores can plan a campaign for (#360), hidden ones too. */
  holidays(): Promise<AdminHoliday[]>;
  finenesses(): Promise<AdminFineness[]>;
  synonyms(query?: ListQuery): Promise<Page<SynonymPair>>;
  users(query?: ListQuery & { role?: Role }): Promise<Page<AdminUser>>;
  user(id: number): Promise<AdminUser | null>;
  reports(): Promise<ProductReport[]>;
  report(id: number): Promise<ProductReport | null>;
  audit(query: ListQuery & { target?: AuditTarget }): Promise<Page<AuditEntry>>;
  metalPrices(): Promise<AdminMetalPrice[]>;
  /** GET /api/v1/admin/interest?days=&storeId=&page=&size= (#359): counts, never buyer names. */
  interest(query: AdminInterestQuery): Promise<Page<AdminInterestRow>>;
  /** GET /admin/chats?q=&page= (#632): stores that wrote in the product chat, the last one first. */
  chats(query: ListQuery): Promise<Page<AdminChat>>;
  /** GET /admin/chats/{storeId}?page=: 200 messages a page from the first one; null when the store never wrote. */
  chat(storeId: number, page: number): Promise<AdminChatDetail | null>;
  /** GET /admin/chats/without-store: seller accounts that have not opened a store. */
  sellersWithoutStore(query: ListQuery): Promise<Page<AdminSellerWithoutStore>>;
  /** GET /admin/team-chats (#641): who wrote to the team, unanswered ones first; `stores` narrows to one side. */
  teamChats(query: ListQuery & { stores?: boolean }): Promise<AdminTeamChatList>;
  /** GET /admin/team-chats/{id}?page=: 200 messages a page from the first one. Audited. */
  teamChat(id: number, page: number): Promise<AdminTeamChatDetail | null>;
  /** GET /admin/intake (V79): stores whose uploads wait, the longest waiting first. */
  intake(query: { page: number; size: number }): Promise<Page<AdminIntake>>;
  /** GET /admin/intake/{storeId}; null for an unknown store. */
  intakeStore(storeId: number, categories: Category[]): Promise<AdminIntakeDetail | null>;
}

/** Search words and the page (from 0) of a list the API searches and pages (#532). */
export type ListQuery = { q?: string; page?: number };

export type AdminInterestQuery = {
  days: InterestDays;
  storeId: number | null;
  page: number;
  size: number;
};

// ------------------------------------------------------------------ demo data
// Invented names and numbers, like the rest of the mock (labelled demo in the UI).

const OWNERS = ["Aynur M.", "Rauf H.", "Səbinə Q.", "Elvin T.", "Nigar Ə.", "Kamran S."];

const APPLICATIONS: Omit<AdminStore, keyof PlanPeriod>[] = [
  ...STORES.map((s, i) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    city: s.city,
    owner: OWNERS[i % OWNERS.length],
    phone: s.phone,
    ownerId: 1000 + s.id,
    // Demo: most sellers sign in by phone (an admin link resets them); one has a verified email.
    ownerEmailVerified: i === 2,
    passwordChangedAt: s.createdAt,
    submittedAt: s.createdAt,
    // Stores in the catalog are live; their own badges are checked under verification.
    status: "APPROVED" as const,
    note: null,
    productCount: PRODUCTS.filter((p) => p.store.id === s.id).length,
    // Sample numbers: one is missing, one was changed and one is from before the check (#469).
    taxId: i === 2 ? null : i === 3 ? "1234567890" : "1234567802",
    taxIdChangedAt: i === 1 ? "2026-11-05T10:00:00+04:00" : null,
    taxIdNeedsCheck: i === 1,
    taxIdBefore: i === 1 ? "1234567801" : null,
  })),
  {
    id: 7,
    slug: "gunes-zerger",
    name: "Günəş Zərgər",
    city: "Şəki",
    owner: "Fidan R.",
    phone: "+994500000007",
    ownerId: 1007,
    ownerEmailVerified: false,
    passwordChangedAt: "2026-11-06T12:30:00+04:00",
    submittedAt: "2026-11-06T12:30:00+04:00",
    status: "PENDING",
    note: null,
    productCount: 0,
  },
  {
    id: 10,
    slug: "mirvari-ev",
    name: "Mirvari Ev",
    city: "Quba",
    owner: "Lalə K.",
    phone: "+994500000010",
    ownerId: 1010,
    ownerEmailVerified: false,
    passwordChangedAt: "2026-11-07T18:10:00+04:00",
    submittedAt: "2026-11-07T18:10:00+04:00",
    status: "PENDING",
    note: null,
    productCount: 0,
  },
  {
    id: 8,
    slug: "almaz-ev",
    name: "Almaz Ev",
    city: "Bakı",
    owner: "Tural N.",
    phone: "+994500000008",
    ownerId: 1008,
    ownerEmailVerified: false,
    passwordChangedAt: "2026-10-20T10:00:00+04:00",
    submittedAt: "2026-10-20T10:00:00+04:00",
    status: "BLOCKED",
    note: "Əyar möhürü olmayan məhsullar təkrar yerləşdirilib.",
    productCount: 0,
  },
  {
    id: 9,
    slug: "test-magaza",
    name: "Test Mağaza",
    city: "Bakı",
    owner: "Orxan B.",
    phone: "+994500000009",
    ownerId: 1009,
    ownerEmailVerified: true,
    passwordChangedAt: "2026-10-28T16:45:00+04:00",
    submittedAt: "2026-10-28T16:45:00+04:00",
    status: "REJECTED",
    note: "VÖEN və ünvan uyğun gəlmir.",
    productCount: 0,
  },
];

/**
 * Demo plans (#397), relative to today so every state stays visible: premium, ending soon, an
 * open request, and the free month from the join day for the rest.
 */
function withPlan(store: (typeof APPLICATIONS)[number]): AdminStore {
  const today = bakuDay(new Date());
  const free = { plan: "FREE" as const, planRequestedAt: null };
  const demo: Record<number, PlanPeriod> = {
    1: { ...free, planEndsOn: addDays(today, 24) },
    2: { plan: "PREMIUM", planEndsOn: addMonths(today, 5), planRequestedAt: null },
    3: { ...free, planEndsOn: addDays(today, 5) },
    4: { ...free, planEndsOn: addDays(today, 12), planRequestedAt: addDays(today, -1) },
    7: { ...free, planEndsOn: addDays(today, 29) },
  };
  return { ...store, ...(demo[store.id] ?? { ...free, planEndsOn: freeEnd(store.submittedAt) }) };
}

/** Every 9th catalog product is shown as freshly submitted, so the queue is never empty. */
const IN_REVIEW = new Set(PRODUCTS.filter((_, i) => i % 9 === 4).map((p) => p.id));

function moderationItem(p: Product): ModerationItem {
  const status: ProductStatus = IN_REVIEW.has(p.id) ? "IN_REVIEW" : p.status;
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    imageUrl: p.images[0]?.url ?? null,
    videoUrl: p.video?.url ?? null,
    hasAiImage: p.images.some((img) => img.aiGenerated),
    store: { id: p.store.id, name: p.store.name },
    metal: p.metal,
    fineness: p.variants[0]?.fineness?.label ?? "",
    priceFrom: p.priceFrom,
    submittedAt: p.publishedAt,
    status,
    note: null,
  };
}

const MODERATION: ModerationItem[] = PRODUCTS.map(moderationItem).sort(
  (a, b) =>
    Number(b.status === "IN_REVIEW") - Number(a.status === "IN_REVIEW") ||
    b.submittedAt.localeCompare(a.submittedAt),
);

const at = (id: number) => STORES.find((s) => s.id === id)!;
const ref = (id: number) => ({ id, name: at(id).name, city: at(id).city });

const VERIFICATIONS: VerificationRequest[] = [
  {
    id: "1",
    store: ref(6),
    check: "seller",
    documents: [
      { id: "d1", kind: "TAX_ID", fileName: "voen.pdf", pages: 1 },
      { id: "d2", kind: "TRADE_LICENSE", fileName: "lisenziya.pdf", pages: 2 },
    ],
    submittedAt: "2026-11-07T11:20:00+04:00",
    status: "PENDING",
    note: null,
  },
  {
    id: "2",
    store: ref(3),
    check: "documents",
    documents: [
      { id: "d3", kind: "ASSAY_CERTIFICATE", fileName: "eyar-sertifikati.jpg", pages: 1 },
    ],
    submittedAt: "2026-11-05T09:05:00+04:00",
    status: "PENDING",
    note: null,
  },
  {
    id: "3",
    store: ref(5),
    check: "expertise",
    documents: [
      { id: "d4", kind: "LAB_REPORT", fileName: "gia-hesabat.pdf", pages: 3 },
      { id: "d5", kind: "ASSAY_CERTIFICATE", fileName: "eyar.pdf", pages: 1 },
    ],
    submittedAt: "2026-11-02T15:40:00+04:00",
    status: "PENDING",
    note: null,
  },
  {
    id: "4",
    store: ref(1),
    check: "documents",
    documents: [{ id: "d6", kind: "TRADE_LICENSE", fileName: "lisenziya.pdf", pages: 2 }],
    submittedAt: "2026-09-02T10:00:00+04:00",
    status: "VERIFIED",
    note: null,
  },
];

const ADMIN_FINENESSES: AdminFineness[] = FINENESSES.map((f) => ({
  ...f,
  productCount: PRODUCTS.filter((p) => p.variants.some((v) => v.fineness?.id === f.id)).length,
}));

const SYNONYMS: SynonymPair[] = [
  { id: 1, term: "üzük", synonym: "uzuk" },
  { id: 2, term: "boyunbağı", synonym: "kulon" },
  { id: 3, term: "qolbaq", synonym: "bilərzik" },
  { id: 4, term: "necklace", synonym: "pendant" },
  { id: 5, term: "earrings", synonym: "studs" },
  { id: 6, term: "кольцо", synonym: "перстень" },
  { id: 7, term: "серьги", synonym: "сережки" },
];

const USERS: AdminUser[] = [
  {
    id: 1,
    name: "Jeparla Admin",
    email: "admin@example.com",
    role: "ADMIN",
    phone: null,
    status: "ACTIVE" as const,
    storeName: null,
    createdAt: "2026-08-20T09:00:00+04:00",
  },
  ...STORES.map((s, i) => ({
    id: 10 + s.id,
    name: OWNERS[i % OWNERS.length],
    email: `seller${s.id}@example.com`,
    role: "MERCHANT" as const,
    phone: null,
    status: "ACTIVE" as const,
    storeName: s.name,
    createdAt: s.createdAt,
  })),
  {
    id: 30,
    name: "Leyla A.",
    email: "leyla@example.com",
    role: "USER",
    phone: null,
    status: "ACTIVE" as const,
    storeName: null,
    createdAt: "2026-10-12T14:20:00+04:00",
  },
  {
    id: 31,
    name: "Murad İ.",
    email: "murad@example.com",
    role: "USER",
    phone: null,
    status: "ACTIVE" as const,
    storeName: null,
    createdAt: "2026-10-30T19:05:00+04:00",
  },
  {
    id: 32,
    name: "Günel S.",
    email: "gunel@example.com",
    role: "USER",
    phone: null,
    status: "ACTIVE" as const,
    storeName: null,
    createdAt: "2026-11-04T08:40:00+04:00",
  },
];

const reported = (i: number) => {
  const p = PRODUCTS[i];
  return {
    product: { id: p.id, slug: p.slug, name: p.name },
    store: { id: p.store.id, name: p.store.name },
  };
};

const REPORTS: ProductReport[] = [
  {
    id: 1,
    ...reported(3),
    reason: "WRONG_PRICE",
    message: "Mağazada qiymət saytdakından 120 manat bahadır.",
    createdAt: "2026-11-07T16:10:00+04:00",
    status: "OPEN",
    note: null,
  },
  {
    id: 2,
    ...reported(11),
    reason: "WRONG_INFO",
    message: "Çəki 3,2 q yazılıb, mağazada 2,8 q dedilər.",
    createdAt: "2026-11-06T11:45:00+04:00",
    status: "OPEN",
    note: null,
  },
  {
    id: 3,
    ...reported(20),
    reason: "FAKE",
    message: "Şəkil başqa saytdan götürülüb.",
    createdAt: "2026-11-05T20:30:00+04:00",
    status: "OPEN",
    note: null,
  },
  {
    id: 4,
    ...reported(7),
    reason: "OTHER",
    message: "WhatsApp nömrəsi cavab vermir.",
    createdAt: "2026-10-29T10:00:00+04:00",
    status: "RESOLVED",
    note: "Mağaza nömrəni yenilədi.",
  },
  {
    id: 5,
    ...reported(15),
    reason: "OFFENSIVE",
    message: "Təsvirdə reklam linki var.",
    createdAt: "2026-10-25T13:15:00+04:00",
    status: "DISMISSED",
    note: "Təsvirdə link tapılmadı, şikayət təsdiqlənmədi.",
  },
];

const AUDIT: AuditEntry[] = [
  {
    id: 12,
    at: "2026-11-07T12:02:00+04:00",
    actor: "admin@example.com",
    target: "PRODUCT",
    targetName: PRODUCTS[2].name.az,
    action: "approve",
    reason: null,
  },
  {
    id: 11,
    at: "2026-11-06T17:40:00+04:00",
    actor: "admin@example.com",
    target: "REPORT",
    targetName: `#4 · ${PRODUCTS[7].store.name}`,
    action: "resolve",
    reason: "Mağaza nömrəni yenilədi.",
  },
  {
    id: 10,
    at: "2026-11-05T09:30:00+04:00",
    actor: "admin@example.com",
    target: "CATALOG",
    targetName: "üzük",
    action: "create",
    reason: null,
  },
  {
    id: 9,
    at: "2026-11-04T10:20:00+04:00",
    actor: "admin@example.com",
    target: "PRICE",
    targetName: "PALLADIUM",
    action: "discard",
    reason: "AMB faylında vergül səhvi, növbəti gün düzəldildi.",
  },
  {
    id: 8,
    at: "2026-11-03T15:00:00+04:00",
    actor: "admin@example.com",
    target: "USER",
    targetName: "seller6@example.com",
    action: "roleChange",
    reason: "Mağaza müraciəti təsdiqləndi, satıcı rolu verildi.",
  },
  {
    id: 7,
    at: "2026-11-02T18:25:00+04:00",
    actor: "admin@example.com",
    target: "CHECK",
    targetName: STORES[0].name,
    action: "verify",
    reason: null,
  },
  {
    id: 6,
    at: "2026-10-28T17:10:00+04:00",
    actor: "admin@example.com",
    target: "STORE",
    targetName: "Test Mağaza",
    action: "reject",
    reason: "VÖEN və ünvan uyğun gəlmir.",
  },
  {
    id: 5,
    at: "2026-10-20T10:30:00+04:00",
    actor: "admin@example.com",
    target: "STORE",
    targetName: "Almaz Ev",
    action: "block",
    reason: "Əyar möhürü olmayan məhsullar təkrar yerləşdirilib.",
  },
];

const METALS: MetalType[] = ["GOLD", "SILVER", "PLATINUM", "PALLADIUM"];

/**
 * Latest and previous business day per metal. Palladium has a next-day quote
 * held by the sanity check (more than 10% up), so the panel always shows one.
 */
const METAL_PRICES: AdminMetalPrice[] = METALS.map((metal) => {
  const rows = METAL_PRICE_HISTORY.filter((p) => p.metal === metal);
  const last = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  const heldOunce =
    metal === "PALLADIUM"
      ? new Big(last.pricePerOunce).times("1.124").round(2, Big.roundHalfUp).toFixed(2)
      : null;
  return {
    metal,
    date: last.date,
    pricePerOunce: last.pricePerOunce,
    pricePerGram: gramPrice(last.pricePerOunce),
    previousPerOunce: prev.pricePerOunce,
    change: percentChange(prev.pricePerOunce, last.pricePerOunce),
    source: "CBAR" as const,
    held: heldOunce
      ? {
          date: "2026-11-04",
          pricePerOunce: heldOunce,
          change: percentChange(last.pricePerOunce, heldOunce),
          status: "HELD" as const,
        }
      : null,
  };
});

/** The demo store's product in review, sent five hours ago as in the demo cabinet. */
async function demoIntake(): Promise<AdminIntake> {
  const waiting = demoProducts().filter((p) => p.status === "IN_REVIEW");
  const since = new Date(Date.now() - 5 * 3_600_000).toISOString();
  return {
    storeId: DEMO_STORE.id,
    storeName: DEMO_STORE.name,
    storeStatus: "APPROVED",
    sellerStatus: DEMO_STORE.verification.seller,
    waitingSince: since,
    lastUploadAt: since,
    readyBy: readyBy(since),
    overdue: false,
    photos: waiting.reduce((n, p) => n + p.product.images.length, 0),
    products: waiting.length,
    singlePhotos: 0,
  };
}

/** A page of the sample rows that match the words, like the API's. */
function samplePage<T>(
  rows: readonly T[],
  { q = "", page = 0 }: ListQuery,
  text: (row: T) => string,
): Page<T> {
  const found = rows.filter((r) => matchesQuery(text(r), q));
  const size = ADMIN_PAGE_SIZE;
  return {
    content: found.slice(page * size, page * size + size),
    page,
    size,
    totalElements: found.length,
    totalPages: Math.ceil(found.length / size),
  };
}

/** One product of the sample data; on the real API only the decision itself is sent. */
export const sampleProduct = (id: number) => MODERATION.find((p) => p.id === id) ?? null;

const mockAdminApi: AdminApi = {
  async chats(query) {
    return samplePage([demoChat().chat], query, (c) => `${c.storeName} ${c.lastText}`);
  },
  async chat(storeId) {
    const detail = demoChat();
    return storeId === detail.chat.storeId ? detail : null;
  },
  async sellersWithoutStore(query) {
    return samplePage(demoWithoutStore(), query, (u) => u.name);
  },
  async teamChats({ stores, ...query }) {
    const demo = demoTeamChats();
    const all = demo.map((d) => d.chat);
    const said = (id: number) =>
      demo.find((d) => d.chat.id === id)!.messages.content.map((m) => m.text);
    const side = all.filter((c) => stores === undefined || (c.writer === "STORE") === stores);
    return {
      waiting: all.filter((c) => c.waiting).length,
      chats: samplePage(side, query, (c) => [c.name, ...said(c.id)].join(" ")),
    };
  },
  async teamChat(id) {
    return demoTeamChats().find((d) => d.chat.id === id) ?? null;
  },
  async intake({ page, size }) {
    const all = [await demoIntake()];
    const content = all.slice(page * size, page * size + size);
    return { content, page, size, totalElements: all.length, totalPages: 1 };
  },
  async intakeStore(storeId) {
    const intake = await demoIntake();
    if (storeId !== intake.storeId) return null;
    return {
      storeId,
      storeName: intake.storeName,
      storeStatus: intake.storeStatus,
      sellerStatus: intake.sellerStatus,
      intake,
      products: demoProducts()
        .filter((p) => p.status === "IN_REVIEW")
        .map((p) => ({ id: p.product.id, status: p.status, input: toInput(p.product) })),
      singlePhotos: [],
    };
  },
  async overview() {
    return {
      intakeStores: 1,
      pendingStores: APPLICATIONS.filter((s) => s.status === "PENDING").length,
      productsInReview: MODERATION.filter((p) => p.status === "IN_REVIEW").length,
      pendingChecks: VERIFICATIONS.filter((v) => v.status === "PENDING").length,
      stores: APPLICATIONS.filter((s) => s.status === "APPROVED").length,
      liveProducts: MODERATION.filter((p) => p.status === "APPROVED").length,
      metalPriceDate: PRICE_DATE,
      openReports: REPORTS.filter((r) => r.status === "OPEN").length,
      heldPrices: METAL_PRICES.filter((m) => m.held?.status === "HELD").length,
    };
  },
  async stores() {
    return APPLICATIONS.map(withPlan);
  },
  async sampleStores() {
    return ADMIN_SAMPLES;
  },
  async taxIdChecks() {
    return APPLICATIONS.filter((s) => s.taxIdNeedsCheck).length;
  },
  async store(id) {
    const store = APPLICATIONS.find((s) => s.id === id);
    return store ? withPlan(store) : null;
  },
  async products({ status, ...query }) {
    return samplePage(
      MODERATION.filter((p) => status === "ALL" || p.status === status),
      query,
      (p) => `${p.name.az} ${p.name.en} ${p.name.ru} ${p.store.name}`,
    );
  },
  async verifications() {
    return VERIFICATIONS;
  },
  async verification(id) {
    return VERIFICATIONS.find((v) => v.id === id) ?? null;
  },
  async categories() {
    return CATEGORIES;
  },
  async collections() {
    // The demo list as V63 creates it; every demo product counts (all are approved).
    return OCCASIONS.map((o, i) => ({ ...o, sortOrder: (i + 1) * 10, active: true }));
  },
  async contactPrompts() {
    return CONTACT_PROMPTS;
  },
  async holidays() {
    return [
      {
        id: 1,
        name: { az: "Novruz bayramı", en: "Novruz", ru: "Новруз" },
        day: "2027-03-20",
        yearly: true,
        active: true,
      },
    ];
  },
  async finenesses() {
    return ADMIN_FINENESSES;
  },
  async synonyms(query = {}) {
    return samplePage(SYNONYMS, query, (p) => `${p.term} ${p.synonym}`);
  },
  async users({ role, ...query } = {}) {
    return samplePage(
      USERS.filter((u) => !role || u.role === role),
      query,
      (u) => `${u.name} ${u.email ?? ""} ${u.phone ?? ""} ${u.storeName ?? ""}`,
    );
  },
  async user(id) {
    return USERS.find((u) => u.id === id) ?? null;
  },
  async reports() {
    return REPORTS;
  },
  async report(id) {
    return REPORTS.find((r) => r.id === id) ?? null;
  },
  async audit({ target, ...query }) {
    return samplePage(
      AUDIT.filter((a) => !target || a.target === target),
      query,
      (a) => `${a.targetName} ${a.actor} ${a.reason ?? ""}`,
    );
  },
  async metalPrices() {
    return METAL_PRICES;
  },
  async interest({ days, storeId, page, size }) {
    const rows = byInterest(
      PRODUCTS.filter((p) => storeId === null || p.store.id === storeId).map((p) => ({
        ...demoInterest(
          { id: p.id, slug: p.slug, name: p.name, imageUrl: p.images[0]?.url ?? null },
          days,
        ),
        store: { id: p.store.id, name: p.store.name, slug: p.store.slug },
      })),
    );
    return {
      content: rows.slice(page * size, page * size + size),
      page,
      size,
      totalElements: rows.length,
      totalPages: Math.ceil(rows.length / size),
    };
  },
};

export const adminApi: AdminApi = USING_MOCK ? mockAdminApi : httpAdminApi;
