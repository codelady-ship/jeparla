import type { AdminPrompt } from "@/types/contact-prompts";

const same = (text: string) => ({ az: text, en: text, ru: text });

/** Questions of the sample data (#361), as V115 creates them: the ring size only for rings. */
export const CONTACT_PROMPTS: AdminPrompt[] = [
  {
    id: 1,
    categoryId: 1,
    title: { az: "Barmaq ölçüsü", en: "Ring size", ru: "Размер кольца" },
    reply: {
      az: "Salam! Bu ölçünü yoxlayıb bir azdan yazırıq.",
      en: "Hello! We are checking this size and will write to you soon.",
      ru: "Здравствуйте! Проверим этот размер и скоро напишем.",
    },
    sizeGuide: true,
    preciousOnly: false,
    sortOrder: 10,
    active: true,
    options: [
      ...[15, 16, 17, 18, 19, 20, 21, 22].map((n, i) => ({ id: i + 1, label: same(String(n)) })),
      { id: 9, label: { az: "Bilmirəm", en: "I do not know", ru: "Не знаю" } },
    ],
  },
  {
    id: 2,
    categoryId: null,
    title: { az: "Büdcə", en: "Budget", ru: "Бюджет" },
    reply: {
      az: "Salam! Bu büdcəyə uyğun məhsulların şəklini və qiymətini göndərə bilərik.",
      en: "Hello! We can send you photos and prices of pieces within this budget.",
      ru: "Здравствуйте! Можем прислать фото и цены изделий в этом бюджете.",
    },
    sizeGuide: false,
    preciousOnly: false,
    sortOrder: 20,
    active: true,
    options: [
      { id: 10, label: { az: "100 ₼-dək", en: "Up to 100 ₼", ru: "До 100 ₼" } },
      { id: 11, label: same("100-300 ₼") },
      { id: 12, label: same("300-700 ₼") },
      { id: 13, label: { az: "700 ₼-dən çox", en: "Over 700 ₼", ru: "Больше 700 ₼" } },
    ],
  },
  {
    id: 3,
    categoryId: null,
    title: { az: "Nə vaxt lazımdır?", en: "When do you need it?", ru: "Когда нужно?" },
    reply: {
      az: "Salam! Bu vaxta hazır olacağını yoxlayıb yazırıq.",
      en: "Hello! We are checking whether it can be ready by then.",
      ru: "Здравствуйте! Проверим, успеем ли к этому сроку.",
    },
    sizeGuide: false,
    preciousOnly: false,
    sortOrder: 30,
    active: true,
    options: [
      { id: 14, label: { az: "Bu həftə", en: "This week", ru: "На этой неделе" } },
      { id: 15, label: { az: "Bu ay", en: "This month", ru: "В этом месяце" } },
      { id: 16, label: { az: "Tələsmirəm", en: "No hurry", ru: "Не спешу" } },
    ],
  },
];
