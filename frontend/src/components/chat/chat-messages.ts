import type { Messages } from "next-intl";

/** The texts the chat reads in the browser (#611), and nothing else of these large namespaces. */
export const chatMessages = (m: Messages) => ({
  Common: m.Common,
  Chat: m.Chat,
  Product: {
    metal: m.Product.metal,
    materialGroup: m.Product.materialGroup,
    materialGroups: m.Product.materialGroups,
  },
  Merchant: { errors: m.Merchant.errors },
  Sell: { errors: m.Sell.errors, fields: { codeAccepted: m.Sell.fields.codeAccepted } },
  Auth: { errors: m.Auth.errors },
});
