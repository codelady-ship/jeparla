/** Promo codes (#399). Times are ISO instants; null = that side has not confirmed yet. */
export type PromoStore = { id: number; name: string; slug: string; percent: number };

export type MyPromo = {
  /** Null until the customer asked for a code. */
  code: string | null;
  use: {
    storeId: number;
    storeName: string;
    storeSlug: string;
    percent: number;
    customerConfirmedAt: string | null;
    storeConfirmedAt: string | null;
  } | null;
  /** Where the code works; empty once it is used. */
  stores: PromoStore[];
};

export type MerchantPromo = {
  percent: number | null;
  enabled: boolean;
  uses: {
    id: number;
    code: string;
    percent: number;
    influencerCode: string | null;
    storeConfirmedAt: string;
    customerConfirmedAt: string | null;
  }[];
};

/** Name and phone are null after the customer deleted the account. */
export type AdminPromoUse = {
  id: number;
  code: string;
  customerName: string | null;
  customerPhone: string | null;
  storeId: number;
  storeName: string;
  percent: number;
  influencerName: string | null;
  influencerCode: string | null;
  storeConfirmedAt: string | null;
  customerConfirmedAt: string | null;
  createdAt: string;
};

/** Only `confirmed` (both sides) counts as a customer. */
export type PromoReport = {
  from: string;
  to: string;
  stores: {
    storeId: number;
    storeName: string;
    confirmed: number;
    storeOnly: number;
    customerOnly: number;
    viaInfluencer: number;
    /** WhatsApp clicks on the store's products: contacts, not customers (#440). */
    contacts: number;
    /** Visits through shared links, most first; the names are under Merchant.share.sources. */
    sources: { source: string; visits: number }[];
  }[];
};

export type Influencer = {
  id: number;
  name: string;
  code: string;
  active: boolean;
  confirmed: number;
};
