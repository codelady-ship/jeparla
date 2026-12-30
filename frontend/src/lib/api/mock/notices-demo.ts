import type { Notification } from "@/lib/api/account";
import type { Page } from "@/types/api";
import { DEMO_STORE } from "./merchant-demo";

const texts = {
  products: ["Yoxlamaya məhsul göndərildi", "Mağazanın məhsulu yoxlanılmağı gözləyir."],
  chat: ["Söhbətdə yeni satıcı", "Mağaza məhsul söhbətində ilk dəfə yazıb."],
  resent: [
    "Düzəlişdən sonra yenidən göndərildi",
    "Mağaza qaytarılan məhsulu düzəldib yenidən göndərib.",
  ],
  document: ["Yeni sənəd", "Mağazanın sənədi yoxlanılmağı gözləyir."],
  team: ["Bizə yazıb", "Mağaza Jeparla komandasına yazıb və cavab gözləyir."],
  store: ["Yeni mağaza müraciəti", "Mağaza təsdiq gözləyir."],
};

/** Sample notices of the admin panel (#633), written in Azerbaijani like a real admin's. */
export function demoNotices(): Page<Notification> {
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const row = (
    id: number,
    kind: string,
    [title, body]: string[],
    link: string,
    hours: number,
    rest: Partial<Notification> = {},
  ): Notification => ({
    id,
    kind,
    language: "az",
    title: `${title}: ${DEMO_STORE.name}`,
    body,
    link,
    createdAt: ago(hours),
    readAt: null,
    count: 1,
    handled: false,
    ...rest,
  });
  const content = [
    row(6, "ADMIN_TEAM_CHAT", texts.team, "/admin/chats/team/1", 0.5, { count: 2 }),
    row(5, "ADMIN_PRODUCTS_SENT", texts.products, "/admin/products", 1, { count: 4 }),
    row(4, "ADMIN_CHAT_WRITTEN", texts.chat, `/admin/chats/${DEMO_STORE.id}`, 3, { handled: null }),
    row(3, "ADMIN_PRODUCTS_RESENT", texts.resent, "/admin/products", 6),
    row(2, "ADMIN_DOCUMENT_SENT", texts.document, "/admin/verification", 26, { readAt: ago(20) }),
    row(1, "ADMIN_STORE_APPLIED", texts.store, "/admin/stores?status=PENDING", 50, {
      readAt: ago(40),
      handled: true,
    }),
  ];
  return { content, page: 0, size: 20, totalElements: content.length, totalPages: 1 };
}
