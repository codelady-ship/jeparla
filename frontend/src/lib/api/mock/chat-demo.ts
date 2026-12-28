import type { AdminChatDetail, AdminSellerWithoutStore } from "@/types/admin";
import { EMPTY_VALUES } from "@/lib/merchant/chat/understand";
import type { KeptContent, KeptMessage } from "@/lib/merchant/chat/log";
import type { Stop } from "@/lib/merchant/chat/stop";
import { DEMO_STORE } from "./merchant-demo";
import { CATEGORIES, FINENESSES } from "./fixtures";

const DAY = 86_400_000;
/** 10:00 in Baku, `days` ago. */
const morning = (days: number) =>
  new Date(new Date(Date.now() - days * DAY).setUTCHours(6, 0, 0, 0)).getTime();

/** A sample chat of two days for the admin pages. */
export function demoChat(): AdminChatDetail {
  const chain = {
    ...EMPTY_VALUES,
    kind: "PRECIOUS" as const,
    name: "Qızıl zəncir",
    category: CATEGORIES.find((c) => c.slug === "zencirler")?.slug ?? "",
    metal: "GOLD" as const,
    fineness: String(FINENESSES.find((f) => f.metal === "GOLD" && f.value === 585)?.id ?? ""),
    weight: "3.2",
    price: "450",
  };
  const ring = { ...EMPTY_VALUES, kind: "PRECIOUS" as const, name: "Gümüş üzük" };
  const says: [number, "SELLER" | "BOT", KeptContent][] = [
    [2, "BOT", { say: "hello", params: { name: DEMO_STORE.name, kind: "PRECIOUS" } }],
    [2, "SELLER", { text: "Qızıl zəncir 585, 3,2 q, 450 azn", photos: ["p1"] }],
    [2, "BOT", { card: "i1", values: chain, photos: ["p1"] }],
    [2, "SELLER", { text: "Bitdi" }],
    [2, "BOT", { list: { ready: 1, rest: 0 } }],
    [2, "BOT", { closing: { count: 1, documents: false, left: 0 } }],
    [1, "SELLER", { text: "Gümüş üzük 925" }],
    [1, "BOT", { card: "i2", values: ring, photos: [] }],
    [1, "BOT", { say: "ask.weight" }],
  ];
  const messages: KeptMessage[] = says.map(([days, from, content], i) => ({
    id: `demo-${i}`,
    at: new Date(morning(days) + i * 60_000).toISOString(),
    from,
    content,
  }));
  const lastAt = messages[6].at;
  const stop: Stop = {
    at: lastAt,
    sent: 0,
    open: [{ name: ring.name, missing: ["photo", "weight", "price"] }],
    question: { say: "ask.weight" },
  };
  return {
    chat: {
      storeId: DEMO_STORE.id,
      storeName: DEMO_STORE.name,
      storeStatus: "APPROVED",
      lastAt,
      lastText: "Gümüş üzük 925",
      messages: messages.length,
      sent: 1,
      unfinished: 1,
      stop,
    },
    messages: {
      content: messages,
      page: 0,
      size: 200,
      totalElements: messages.length,
      totalPages: 1,
    },
    photos: { p1: "/demo/necklace-gold-1.jpg" },
  };
}

export const demoWithoutStore = (): AdminSellerWithoutStore[] => [
  {
    userId: 2001,
    name: "Leyla M.",
    contact: "+994500000021",
    createdAt: new Date(morning(3)).toISOString(),
  },
];
