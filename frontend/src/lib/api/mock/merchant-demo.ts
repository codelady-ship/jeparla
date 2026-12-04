import type { Session } from "@/lib/auth/session";
import type { Product, ProductStatus } from "@/types/api";
import { PRODUCTS, STORES } from "./fixtures";

/**
 * Demo sellers: merchant@... owns the approved demo store with its products;
 * merchant+new@... and accounts made in the /sell wizard (phone as id) own a new
 * store that still waits for checks and has no products.
 */
export function isNewDemoSeller(session: Session): boolean {
  const local = session.email.split("@")[0]?.toLowerCase() ?? "";
  return local.startsWith("merchant+") || session.email.startsWith("+");
}

export const DEMO_STORE = STORES[0];

/** Private demo products next to the public ones, so every status is visible. */
const EXTRA: { from: number; id: number; status: ProductStatus; note: string | null }[] = [
  { from: 0, id: 9001, status: "DRAFT", note: null },
  { from: 1, id: 9002, status: "IN_REVIEW", note: null },
  {
    from: 2,
    id: 9003,
    status: "RETURNED",
    note: "Əyar möhürünün aydın şəkli lazımdır. / A clear photo of the hallmark is needed.",
  },
  { from: 3, id: 9004, status: "INACTIVE", note: null },
];

export function demoProducts(): { product: Product; status: ProductStatus; note: string | null }[] {
  const own = PRODUCTS.filter((p) => p.store.id === DEMO_STORE.id);
  return [
    ...EXTRA.map((e) => ({
      product: { ...own[e.from], id: e.id, slug: `${own[e.from].slug}-${e.id}` },
      status: e.status,
      note: e.note,
    })),
    ...own.map((p) => ({ product: p, status: p.status, note: null })),
  ];
}

/**
 * Does the demo seller of this session own product `id`? Pure data, no request scope: the
 * proxy asks it before a cabinet product page renders (#319).
 */
export function demoSellerOwns(session: Session, id: number): boolean {
  return !isNewDemoSeller(session) && demoProducts().some((p) => p.product.id === id);
}
