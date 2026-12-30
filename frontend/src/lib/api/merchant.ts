import { cache } from "react";
import type { Session } from "@/lib/auth/session";
import type { Product, ProductStatus, StorePost } from "@/types/api";
import type {
  MerchantDashboard,
  MerchantIntake,
  MerchantProduct,
  MerchantProductRow,
  MerchantStore,
  ProductInput,
} from "@/types/merchant";
import type { InterestDays, MerchantInterest } from "@/types/interest";
import type { ReferralDays, ReferralStats, ShareLink } from "@/types/share";
import type { StorePrompt } from "@/types/contact-prompts";
import { CONTACT_PROMPTS } from "./mock/contact-prompts";
import type { Campaign, Holiday, PricingExample } from "@/types/smart-pricing";
import { SITE_URL } from "@/i18n/alternates";
import { DEMO_SHARE_CODE } from "@/lib/share-link";
import { suggestAudience } from "@/lib/merchant/audience";
import { userFetch } from "@/lib/auth/backend";
import { EMPTY_PRICING } from "@/lib/merchant/draft";
import { readyBy } from "@/lib/merchant/intake";
import { metalLinkedBreakdown } from "@/lib/pricing";
import { toMerchantProduct, type BackendProduct } from "@/lib/merchant/backend";
import { ApiError } from "./http";
import { api as publicApi, USING_MOCK } from "./index";
import { CATEGORIES, OCCASIONS, PRODUCT_OCCASIONS } from "./mock/fixtures";
import { addDays, bakuDay } from "@/lib/store-plan";
import { byInterest, demoInterest, sumInterest } from "./mock/interest";
import { DEMO_STORE, demoProducts, isNewDemoSeller } from "./mock/merchant-demo";

export { isNewDemoSeller };

/**
 * Merchant cabinet reads (PLAN 5.5): GET /api/v1/merchant/{store,dashboard,products}.
 * The backend finds the store from the JWT and checks ownership on every call; the
 * session argument only picks the demo store while the mock is in use.
 */
export interface MerchantApi {
  store(): Promise<MerchantStore>;
  dashboard(): Promise<MerchantDashboard>;
  products(): Promise<MerchantProductRow[]>;
  product(id: number): Promise<MerchantProduct | null>;
  /** GET /api/v1/merchant/store/intake (V79): own uploads that wait, with their real times. */
  intake(): Promise<MerchantIntake>;
  /** GET /api/v1/merchant/store/share (#100) */
  share(): Promise<ShareLink>;
  /** GET /api/v1/merchant/referrals?days= (#100): own store only, checked by the backend. */
  referrals(days: ReferralDays): Promise<ReferralStats>;
  /** GET /api/v1/merchant/store/posts (#349): the store's own posts, newest first. */
  posts(): Promise<StorePost[]>;
  /** GET /api/v1/merchant/store/interest?days= (#359): own store only, counts without names. */
  interest(days: InterestDays): Promise<MerchantInterest>;
  /** GET /api/v1/merchant/campaigns (#360): the store's discounts, open ones first. */
  campaigns(): Promise<Campaign[]>;
  /** GET /api/v1/merchant/campaigns/holidays (#360): holidays of the next 60 days, the nearest first. */
  holidays(): Promise<Holiday[]>;
  /** GET /api/v1/merchant/contact-prompts (#361): what buyers chose in the last 30 days and the own replies. */
  contactPrompts(): Promise<StorePrompt[]>;
  /** GET /api/v1/merchant/pricing/example (#360): one worked price at today's metal price. */
  pricingExample(): Promise<PricingExample>;
}

/** Sample plan (#397): the free month, relative to today. */
const demoPlan = (days: number) => ({
  plan: "FREE" as const,
  planEndsOn: addDays(bakuDay(new Date()), days),
  planRequestedAt: null,
});

/**
 * Sample statistics are all zero: the demo has no visitors, and the cabinet must not show a
 * number nobody counted. The days still run from the window start, as the backend sends them.
 */
export function emptyReferralStats(days: ReferralDays, now = new Date()): ReferralStats {
  const daily = Array.from({ length: days }, (_, i) => ({
    day: bakuDay(new Date(now.getTime() - (days - 1 - i) * 86_400_000)),
    visits: 0,
    whatsappClicks: 0,
  }));
  return {
    days,
    from: daily[0].day,
    to: daily[daily.length - 1].day,
    visits: 0,
    whatsappClicks: 0,
    sources: [],
    daily,
  };
}

const STATUSES: ProductStatus[] = ["DRAFT", "IN_REVIEW", "APPROVED", "RETURNED", "INACTIVE"];

/** Deterministic demo statistics (labelled "demo data" in the UI). */
const viewsOf = (id: number) => 20 + ((id * 137) % 400);

/** The demo product in review was sent five hours ago. */
const demoSubmittedAt = (status: ProductStatus) =>
  status === "IN_REVIEW" ? new Date(Date.now() - 5 * 3_600_000).toISOString() : null;

function toRow({ product: p, status, note }: ReturnType<typeof demoProducts>[number]) {
  const row: MerchantProductRow = {
    id: p.id,
    slug: p.slug,
    name: p.name,
    imageUrl: p.images[0]?.url ?? null,
    categoryId: p.categoryId,
    status,
    priceFrom: p.priceFrom.amount,
    variantCount: p.variants.length,
    views: status === "APPROVED" || status === "INACTIVE" ? viewsOf(p.id) : 0,
    updatedAt: p.publishedAt,
    reviewNote: note,
    submittedAt: demoSubmittedAt(status),
  };
  return row;
}

export function toInput(p: Product): ProductInput {
  return {
    images: p.images.map((img, i) => ({ id: `img${i}`, url: img.url, name: img.url })),
    name: p.name.az,
    category: CATEGORIES.find((c) => c.id === p.categoryId)?.slug ?? "",
    audience: suggestAudience(p.categoryId, CATEGORIES),
    description: p.description.az,
    metal: p.metal ?? "",
    fineness: String(p.variants[0]?.fineness?.id ?? ""),
    pricingMode: p.variants[0]?.pricingMode ?? "FIXED",
    pricing: (() => {
      const r = p.variants.find((v) => v.pricing)?.pricing;
      return r
        ? {
            laborPerGram: r.laborPerGram,
            laborFixed: r.laborFixed,
            stonePrice: r.stonePrice,
            markupPercent: r.markupPercent,
            minPrice: r.minPrice ?? "",
            maxPrice: r.maxPrice ?? "",
          }
        : { ...EMPTY_PRICING };
    })(),
    variants: p.variants.map((v) => ({
      key: `v${v.id}`,
      size: v.size ?? "",
      weightGrams: v.weightGrams ?? "",
      price: v.price.amount,
      stockStatus: v.stockStatus,
    })),
    stones: p.stones.map((s, i) => ({
      key: `s${i}`,
      type: s.type,
      origin: s.origin,
      carat: s.carat ?? "",
      count: String(s.count),
      certificateLab: s.certificateLab ?? "",
      certificateNumber: s.certificateNumber ?? "",
    })),
    docs: [],
    collectionIds: OCCASIONS.filter((o) => PRODUCT_OCCASIONS.get(p.id)?.includes(o.slug)).map(
      (o) => o.id,
    ),
  };
}

function mockMerchantApi(session: Session): MerchantApi {
  const fresh = isNewDemoSeller(session);
  const items = fresh ? [] : demoProducts();
  return {
    async store() {
      if (fresh)
        return {
          id: 100,
          slug: "yeni-magaza",
          name: session.name,
          city: "",
          address: "",
          whatsapp: session.email.startsWith("+") ? session.email : "",
          social: "",
          instagram: "",
          description: "",
          openingHours: "",
          sellerStatus: "PENDING",
          ...demoPlan(30),
        };
      return {
        id: DEMO_STORE.id,
        slug: DEMO_STORE.slug,
        name: DEMO_STORE.name,
        city: DEMO_STORE.city,
        address: DEMO_STORE.address,
        whatsapp: DEMO_STORE.whatsapp,
        social: "@ayzer.demo",
        instagram: "",
        description: DEMO_STORE.description.az,
        openingHours: "Mo-Fr 10:00-19:00; Sa 11:00-17:00",
        taxId: "1234567802",
        sellerStatus: DEMO_STORE.verification.seller,
        ...demoPlan(24),
      };
    },
    async dashboard() {
      const rows = items.map(toRow);
      const counts = Object.fromEntries(
        STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length]),
      ) as MerchantDashboard["counts"];
      const views = rows.reduce((sum, r) => sum + (r.views ?? 0), 0);
      return { views, whatsappClicks: Math.round(views * 0.06), counts };
    },
    async products() {
      return items.map(toRow);
    },
    async share() {
      const url = `${SITE_URL}/s/${DEMO_SHARE_CODE}`;
      return { code: DEMO_SHARE_CODE, url, qrUrl: `${url}?ref=qr`, active: !fresh };
    },
    async referrals(days) {
      return emptyReferralStats(days);
    },
    // The sample data keeps no files, so it has no posts either (#349).
    async posts() {
      return [];
    },
    // Sample numbers for the demo store (labelled in the UI); a new seller has none yet.
    async interest(days) {
      const products = byInterest(
        items
          .filter((i) => i.status === "APPROVED")
          .map(({ product: p }) =>
            demoInterest(
              { id: p.id, slug: p.slug, name: p.name, imageUrl: p.images[0]?.url ?? null },
              days,
            ),
          ),
      );
      return { days, totals: sumInterest(products), products };
    },
    // The sample data has no jobs that change prices, so it has no campaigns either (#360).
    async campaigns() {
      return [];
    },
    async holidays() {
      return [];
    },
    // The sample data counts no answers.
    async contactPrompts() {
      return CONTACT_PROMPTS.map(({ id, title, reply }) => ({
        id,
        title,
        clicks: 0,
        answers: [],
        suggestion: reply,
        reply: null,
      }));
    },
    async pricingExample() {
      const quote = (await publicApi.latestMetalPrices()).find((q) => q.metal === "GOLD")!;
      const piece = { weightGrams: "3.000", fineness: 585 };
      const b = metalLinkedBreakdown({
        ...piece,
        pureGramPrice: quote.pricePerGram,
        rule: {
          laborPerGram: "0",
          laborFixed: "0",
          stonePrice: "0",
          markupPercent: "20",
          minPrice: null,
          maxPrice: null,
        },
      });
      const azn = (amount: string) => ({ amount, currency: "AZN" as const });
      return {
        metal: "GOLD",
        ...piece,
        gramPrice: azn(quote.pricePerGram),
        quoteDate: quote.date,
        markupPercent: "20",
        metalValue: azn(b.metal),
        markup: azn(b.markup),
        price: azn(b.total),
      };
    },
    async product(id) {
      const hit = items.find((i) => i.product.id === id);
      if (!hit) return null;
      const { product: p, status, note } = hit;
      return {
        id,
        status,
        input: toInput(p),
        submittedAt: demoSubmittedAt(status),
        publishedAt: status === "APPROVED" ? p.publishedAt : null,
        reviewNote: note,
        otherNames: { en: p.name.en, ru: p.name.ru },
        aiImageUrls: p.images.filter((img) => img.aiGenerated).map((img) => img.url),
      };
    },
    async intake() {
      const waiting = items.filter((i) => i.status === "IN_REVIEW");
      const photos = (list: typeof items) =>
        list.reduce((n, i) => n + i.product.images.filter((img) => !img.aiGenerated).length, 0);
      const waitingSince = waiting.length > 0 ? demoSubmittedAt("IN_REVIEW") : null;
      return {
        photoCount: photos(items),
        photos: photos(waiting),
        products: waiting.length,
        waitingSince,
        readyBy: waitingSince && readyBy(waitingSince),
        overdue: false,
        speedUp: null,
      };
    },
  };
}

/** One read per render: the "has this seller a store" check and the page share it (#533). */
const readStore = cache(() => userFetch<MerchantStore>("/merchant/store"));

/**
 * The backend finds the store from the access token; the proxy refreshed the token before
 * this render (server components never rotate it themselves).
 */
function httpMerchantApi(): MerchantApi {
  return {
    store: () => readStore(),
    dashboard: () => userFetch<MerchantDashboard>("/merchant/dashboard"),
    products: () => userFetch<MerchantProductRow[]>("/merchant/products"),
    intake: () => userFetch<MerchantIntake>("/merchant/store/intake"),
    share: () => userFetch<ShareLink>("/merchant/store/share"),
    referrals: (days) => userFetch<ReferralStats>("/merchant/referrals", { query: { days } }),
    posts: () => userFetch<StorePost[]>("/merchant/store/posts"),
    interest: (days) =>
      userFetch<MerchantInterest>("/merchant/store/interest", { query: { days } }),
    campaigns: () => userFetch<Campaign[]>("/merchant/campaigns"),
    contactPrompts: () => userFetch<StorePrompt[]>("/merchant/contact-prompts"),
    holidays: () => userFetch<Holiday[]>("/merchant/campaigns/holidays"),
    pricingExample: () => userFetch<PricingExample>("/merchant/pricing/example"),
    async product(id) {
      try {
        const [p, categories] = await Promise.all([
          userFetch<BackendProduct>(`/merchant/products/${id}`),
          publicApi.listCategories(),
        ]);
        return toMerchantProduct(p, categories);
      } catch (e) {
        // Someone else's product is 403, a deleted one 404: both are "not found" here.
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) return null;
        throw e;
      }
    },
  };
}

export function merchantApi(session: Session): MerchantApi {
  return USING_MOCK ? mockMerchantApi(session) : httpMerchantApi();
}
