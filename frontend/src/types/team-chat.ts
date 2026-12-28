import type { LocalizedText, Page } from "./api";

/** The chat with the Jeparla team (#641, backend az.jeparla.teamchat). */
export type TeamMessage = {
  /** Place in the conversation. */
  seq: number;
  id: string;
  at: string;
  from: "WRITER" | "TEAM";
  /** Plain text. */
  text: string;
  product: { slug: string; name: LocalizedText } | null;
};

export type TeamChatWriter = "STORE" | "CUSTOMER" | "GUEST";

/** The own conversation; a guest without a name has not started one. */
export type TeamChat = {
  writer: TeamChatWriter;
  name: string | null;
  status: "OPEN" | "CLOSED" | null;
  messages: TeamMessage[];
  hasOlder: boolean;
  unread: number;
};

export type AdminTeamChat = {
  id: number;
  writer: TeamChatWriter;
  name: string;
  /** Of a guest: as typed, not confirmed. */
  contact: string | null;
  storeId: number | null;
  status: "OPEN" | "CLOSED";
  waiting: boolean;
  lastAt: string;
  lastText: string;
  lastFrom: TeamMessage["from"];
  messages: number;
};

export type AdminTeamChatList = { waiting: number; chats: Page<AdminTeamChat> };
export type AdminTeamChatDetail = { chat: AdminTeamChat; messages: Page<TeamMessage> };
