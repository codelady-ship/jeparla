import type { AdminSampleStore, SampleProduct, SampleStore } from "@/types/sample";

/** An invented sample store (#646) for the sample data: no real store is ever named here. */
const product = (
  ref: string,
  name: SampleProduct["name"],
  rest: Partial<SampleProduct>,
  photo: string,
): SampleProduct => ({
  ref,
  name,
  description: { az: "", en: "", ru: "" },
  categorySlug: null,
  metal: null,
  material: null,
  fineness: null,
  weightGrams: null,
  size: null,
  price: null,
  postUrl: "https://www.instagram.com/p/NUMUNE00000/",
  postDate: "2026-11-20",
  images: [{ url: `/demo/${photo}`, width: 1024, height: 1280 }],
  ...rest,
});

export const SAMPLE_STORES: SampleStore[] = [
  {
    slug: "numune-zergerlik",
    name: "Nümunə Zərgərlik",
    city: "Bakı",
    address: null,
    instagram: "numune.zergerlik",
    instagramUrl: "https://www.instagram.com/numune.zergerlik/",
    sellerKind: "PRECIOUS",
    description: {
      az: "Üzük və sırğalar satan uydurma mağaza.",
      en: "An invented store that sells rings and earrings.",
      ru: "Вымышленный магазин колец и серёг.",
    },
    products: [
      product(
        "01",
        { az: "Qaşlı üzük", en: "Ring with a stone", ru: "Кольцо с камнем" },
        {
          categorySlug: "uzukler",
          metal: "GOLD",
          fineness: 585,
          price: { amount: "420.00", currency: "AZN" },
          images: ["ring-gold-1.jpg", "earrings-gold-1.jpg"].map((f) => ({
            url: `/demo/${f}`,
            width: 1024,
            height: 1280,
          })),
        },
        "ring-gold-1.jpg",
      ),
      product(
        "02",
        { az: "Halqa sırğa", en: "Hoop earrings", ru: "Серьги-кольца" },
        { categorySlug: "sirgalar" },
        "earrings-gold-2.jpg",
      ),
    ],
  },
];

export const ADMIN_SAMPLES: AdminSampleStore[] = [
  {
    id: 1,
    status: "OPEN",
    whatsapp: "+994500000000",
    page: SAMPLE_STORES[0],
    linkExpiresAt: "2027-01-11T09:00:00Z",
    claim: null,
    requests: [
      {
        id: 1,
        kind: "REMOVE",
        phone: "+994500000001",
        note: null,
        createdAt: "2026-12-27T09:00:00Z",
      },
    ],
  },
];
