"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CART_PRICES_KEY, readCartPrices } from "@/lib/cart/cart";
import { cart } from "@/lib/cart/list";
import type { SavedPrice } from "@/lib/saved-prices";

const none: Record<string, SavedPrice> = {};
let cache: { raw: string | null; value: Record<string, SavedPrice> } = { raw: null, value: none };

// Stable snapshot: re-parse only when the stored text changed.
function snapshot(): Record<string, SavedPrice> {
  let raw: string | null = null;
  try {
    raw = globalThis.localStorage?.getItem(CART_PRICES_KEY) ?? null;
  } catch {
    return none;
  }
  if (raw !== cache.raw) cache = { raw, value: readCartPrices() };
  return cache.value;
}

/** The price each cart item had when it was added; follows adds and removes. */
export function useCartPrices(): Record<string, SavedPrice> {
  return useSyncExternalStore(cart.subscribe, snapshot, () => none);
}

type Numbers = { key: string; data: Record<string, string> };

/**
 * WhatsApp numbers of the stores in the cart, by slug. Undefined while loading; a store
 * missing from the answer has no number.
 */
export function useStoreWhatsapp(slugs: readonly string[]): Record<string, string> | undefined {
  const key = [...slugs].sort().join(",");
  const [result, setResult] = useState<Numbers>({ key: "", data: {} });

  useEffect(() => {
    if (key === "") return;
    const ctrl = new AbortController();
    fetch(`/api/cart/stores?slugs=${encodeURIComponent(key)}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ slug: string; whatsapp: string }[]>) : []))
      .then((rows) =>
        setResult({ key, data: Object.fromEntries(rows.map((r) => [r.slug, r.whatsapp])) }),
      )
      .catch(() => {
        if (!ctrl.signal.aborted) setResult({ key, data: {} });
      });
    return () => ctrl.abort();
  }, [key]);

  return result.key === key ? result.data : undefined;
}
