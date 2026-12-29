import type { AdminTeamChat, AdminTeamChatDetail, TeamMessage } from "@/types/team-chat";
import { DEMO_STORE } from "./merchant-demo";

const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

type Said = [hours: number, from: TeamMessage["from"], text: string];

const CHATS: [Pick<AdminTeamChat, "id" | "writer" | "name" | "contact" | "storeId">, Said[]][] = [
  [
    {
      id: 1,
      writer: "STORE",
      name: DEMO_STORE.name,
      contact: "+994 00 000 00 01",
      storeId: DEMO_STORE.id,
    },
    [
      [50, "WRITER", "Salam. Mağazanın loqosunu haradan dəyişmək olar?"],
      [47, "TEAM", "Salam. Kabinetdə «Mağaza profili» bölməsində, ən yuxarıda."],
      [2, "WRITER", "Tapdım, sağ olun. Bir də filial əlavə etmək istəyirəm."],
    ],
  ],
  [
    { id: 2, writer: "GUEST", name: "Leyla (nümunə)", contact: "leyla@example.com", storeId: null },
    [
      [30, "WRITER", "Üzük ölçümü bilmirəm, necə seçim?"],
      [
        28,
        "TEAM",
        "Ölçü bələdçisi səhifəsində evdə ölçmə qaydası var. Mağaza da ölçünü dəqiqləşdirəcək.",
      ],
    ],
  ],
];

/** Invented conversations with the team for the admin pages of the sample data. */
export function demoTeamChats(): AdminTeamChatDetail[] {
  return CHATS.map(([who, said]) => {
    const content = said.map(([hours, from, text], i): TeamMessage => ({
      seq: who.id * 100 + i,
      id: `demo-${who.id}-${i}`,
      at: at(hours),
      from,
      text,
      product: null,
    }));
    const last = content.at(-1)!;
    return {
      chat: {
        ...who,
        status: "OPEN",
        waiting: last.from === "WRITER",
        lastAt: last.at,
        lastText: last.text,
        lastFrom: last.from,
        messages: content.length,
      },
      messages: { content, page: 0, size: 200, totalElements: content.length, totalPages: 1 },
    };
  });
}
