import { userFetch } from "@/lib/auth/backend";
import type { MerchantDraft, TextDraft } from "@/lib/merchant/bulk";
import { USING_MOCK } from "./mode";

/** GET /merchant/drafts (server components). No drafts with the sample data. */
export const allDrafts = (): Promise<(MerchantDraft | TextDraft)[]> =>
  USING_MOCK ? Promise.resolve([]) : userFetch("/merchant/drafts");

const hasPhoto = (d: MerchantDraft | TextDraft): d is MerchantDraft => d.source !== "TEXT";

/** Those with a photo; the values without one are for the chat, which asks for the photo. */
export const merchantDrafts = async () => (await allDrafts()).filter(hasPhoto);
