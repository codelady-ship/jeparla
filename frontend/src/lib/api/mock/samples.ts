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
  postUrl: "https://www.instagram.com/p/UYDURMA0000/",
  postDate: "2026-11-20",
  images: [{ url: `/demo/${photo}`, width: 1024, height: 1280 }],
  video: null,
  ...rest,
});

export const SAMPLE_STORES: SampleStore[] = [
  {
    slug: "uydurma-zergerlik",
    name: "Uydurma Zərgərlik",
    city: "Bakı",
    address: null,
    instagram: "uydurma.zergerlik",
    instagramUrl: "https://www.instagram.com/uydurma.zergerlik/",
    whatsapp: "+994500000000",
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
          video: {
            url: "/demo/ring-video.mp4",
            contentType: "video/mp4",
            durationMs: 7920,
            width: 480,
            height: 600,
            // The free stock clip (docs/credits.md), marked here to show the label.
            aiGenerated: true,
          },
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
    products: [
      ...SAMPLE_STORES[0].products.map((p, i) => ({
        id: i + 1,
        ref: p.ref,
        name: p.name,
        image: p.images[0].url,
        hiddenBy: null,
      })),
      {
        id: 3,
        ref: "03",
        name: { az: "Gümüş zəncir", en: "Silver chain", ru: "Серебряная цепочка" },
        image: "/demo/ring-gold-1.jpg",
        hiddenBy: "WAITING",
      },
    ],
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
