import { userFetch } from "@/lib/auth/backend";
import type { AdminPromoUse, Influencer, MerchantPromo, MyPromo, PromoReport } from "@/types/promo";
import { USING_MOCK } from "./mode";

/**
 * Promo code reads of the signed-in user (#399). The sample data has no promo codes: the pages
 * show their empty state and say so instead of invented customers.
 */
export const myPromo = async (): Promise<MyPromo> =>
  USING_MOCK ? { code: null, use: null, stores: [] } : userFetch<MyPromo>("/promo");

export const merchantPromo = async (): Promise<MerchantPromo> =>
  USING_MOCK
    ? { percent: null, enabled: false, uses: [] }
    : userFetch<MerchantPromo>("/merchant/promo");

type UsesPage = { content: AdminPromoUse[]; totalPages: number; totalElements: number };

export async function adminPromo(
  page: number,
): Promise<{ report: PromoReport | null; influencers: Influencer[]; uses: UsesPage }> {
  if (USING_MOCK)
    return {
      report: null,
      influencers: [],
      uses: { content: [], totalPages: 0, totalElements: 0 },
    };
  const [report, influencers, uses] = await Promise.all([
    userFetch<PromoReport>("/admin/promo/report"),
    userFetch<Influencer[]>("/admin/promo/influencers"),
    userFetch<UsesPage>("/admin/promo/uses", { query: { page, size: 20 } }),
  ]);
  return { report, influencers, uses };
}
