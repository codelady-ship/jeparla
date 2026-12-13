import type { PriceAlert, PriceAlertSettings } from "@/lib/price-alerts";
import type { Money, ProductSummary } from "@/types/api";

/**
 * The cart and price targets of the sample data mode (#359): kept in this server's memory per
 * signed-in demo account, gone on restart. Only for local demos and CI without a backend; with
 * the real API these calls go to /api/v1/cart and /api/v1/price-alerts.
 */
type CartEntry = { addedAt: string; savedPrice: Money | null };
type AlertEntry = { target: Money; createdAt: string };

const carts = new Map<string, Map<number, CartEntry>>();
const alerts = new Map<string, Map<number, AlertEntry>>();
const settings = new Map<string, PriceAlertSettings>();

export const MOCK_LIMIT = 100;

const of = <V>(store: Map<string, Map<number, V>>, user: string) => {
  let m = store.get(user);
  if (!m) store.set(user, (m = new Map()));
  return m;
};

/** Newest first, like the backend; products no longer public are left out. */
export function cartRows(user: string, products: ProductSummary[]) {
  const m = of(carts, user);
  return products
    .filter((p) => m.has(p.id))
    .map((p) => ({ product: p, ...m.get(p.id)! }))
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export const cartIds = (user: string) => [...of(carts, user).keys()];

export function putCart(user: string, id: number, price: Money | null, now = new Date()) {
  const m = of(carts, user);
  if (m.has(id)) return true;
  if (m.size >= MOCK_LIMIT) return false;
  m.set(id, { addedAt: now.toISOString(), savedPrice: price });
  return true;
}

export const deleteCart = (user: string, id: number) => void of(carts, user).delete(id);

/** The import keeps the first price an item had, from the account or else from the browser. */
export function importCart(
  user: string,
  ids: number[],
  prices: { productId: number; amount: string; currency: string; savedAt: string }[],
  known: Set<number>,
) {
  const m = of(carts, user);
  for (const id of ids) {
    if (!known.has(id) || m.has(id) || m.size >= MOCK_LIMIT) continue;
    const p = prices.find((x) => x.productId === id);
    m.set(id, {
      addedAt: p?.savedAt ?? new Date().toISOString(),
      savedPrice: p ? { amount: p.amount, currency: p.currency as Money["currency"] } : null,
    });
  }
}

export function alertRows(user: string, products: ProductSummary[]): PriceAlert[] {
  const m = of(alerts, user);
  return products
    .filter((p) => m.has(p.id))
    .map((p) => ({ product: p, ...m.get(p.id)!, notifiedAt: null }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const alertIds = (user: string) => [...of(alerts, user).keys()];

export function putAlert(user: string, id: number, target: Money, now = new Date()) {
  const m = of(alerts, user);
  const old = m.get(id);
  if (!old && m.size >= MOCK_LIMIT) return false;
  m.set(id, { target, createdAt: old?.createdAt ?? now.toISOString() });
  return true;
}

export const deleteAlert = (user: string, id: number) => void of(alerts, user).delete(id);

export const alertSettings = (user: string): PriceAlertSettings =>
  settings.get(user) ?? { emailEnabled: true, storeNewsEnabled: true };

/** Like the backend: a missing storeNewsEnabled keeps the current choice (#365). */
export const setAlertSettings = (
  user: string,
  next: { emailEnabled: boolean; storeNewsEnabled?: boolean },
) =>
  void settings.set(user, {
    emailEnabled: next.emailEnabled,
    storeNewsEnabled: next.storeNewsEnabled ?? alertSettings(user).storeNewsEnabled,
  });
