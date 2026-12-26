import type { Messages } from "next-intl";

/** What the seller wizard says, the same on /sell and in the cabinet (#533). */
export const wizardMessages = (m: Messages) => ({
  Common: m.Common,
  Errors: m.Errors,
  Sell: m.Sell,
  Auth: m.Auth,
  // The last screen sends documents as the cabinet does (#535)
  // and offers the models again when they were not saved; the picker beside the form is the same (#582).
  Merchant: {
    documents: m.Merchant.documents,
    profile: { storeModels: m.Merchant.profile.storeModels },
  },
});
