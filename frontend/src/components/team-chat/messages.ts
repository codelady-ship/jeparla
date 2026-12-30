import type { Messages } from "next-intl";

/** The texts the team chat reads in the browser. */
export const teamChatMessages = (m: Messages) => ({
  Common: m.Common,
  TeamChat: m.TeamChat,
  Chat: { input: m.Chat.input },
  Merchant: { errors: m.Merchant.errors },
  Sell: { errors: m.Sell.errors },
  Auth: { errors: m.Auth.errors },
});
