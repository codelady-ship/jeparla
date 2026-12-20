"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ProductGrid } from "@/components/product/product-grid";
import { Button } from "@/components/ui/button";
import { cart } from "@/lib/cart/list";
import {
  forYou,
  setSuggestionsOff,
  signalIds,
  suggestionsOff,
  type Kinds,
  type Signals,
} from "@/lib/catalog/for-you";
import { readRecent as readViewed } from "@/lib/recently-viewed";
import { favorites } from "@/lib/saved-list";
import { readRecent as readSearches } from "@/lib/search/recent";
import type { ProductSummary } from "@/types/api";

const SHOWN = 8;
const MIN = 4;

type State = { kind: "hidden" } | { kind: "off" } | { kind: "on"; products: ProductSummary[] };

const readSignals = (): Signals => ({
  viewed: readViewed(),
  favorites: favorites.get(),
  cart: cart.get(),
  searches: readSearches(),
});

async function load<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return res.json() as Promise<T>;
}

/**
 * "For you" under the catalog (#403): pieces like those this browser searched for, opened, saved
 * or put in the cart. Loaded only when the visitor scrolls near it and only with such a signal.
 * The server HTML has nothing here, so the page is the same for everyone and for crawlers.
 */
export function ForYou() {
  const t = useTranslations("ForYou");
  const anchor = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const turned = useRef(false);
  const [near, setNear] = useState(false);
  const [round, setRound] = useState(0);
  const [state, setState] = useState<State>({ kind: "hidden" });

  useEffect(() => {
    const el = anchor.current;
    if (!el) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNear(true);
        seen.disconnect();
      },
      { rootMargin: "400px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    let live = true;
    const choose = async (): Promise<State> => {
      const signals = readSignals();
      const ids = signalIds(signals);
      if (ids.length === 0 && signals.searches.length === 0) return { kind: "hidden" };
      if (suggestionsOff()) return { kind: "off" };
      const [known, candidates] = await Promise.all([
        ids.length ? load<ProductSummary[]>(`/api/saved?ids=${ids.join(",")}`) : [],
        load<{ products: ProductSummary[]; kinds: Kinds }>("/api/suggestions"),
      ]);
      const products = forYou(signals, known, candidates.products, SHOWN, candidates.kinds);
      return products.length < MIN ? { kind: "hidden" } : { kind: "on", products };
    };
    choose()
      .catch((): State => ({ kind: "hidden" }))
      .then((next) => live && setState(next));
    return () => {
      live = false;
    };
  }, [near, round]);

  // The pressed button is replaced by the other one: keyboard focus moves on to it.
  useEffect(() => {
    if (!turned.current) return;
    turned.current = false;
    button.current?.focus({ preventScroll: true });
  }, [state]);

  function turn(off: boolean) {
    turned.current = true;
    setSuggestionsOff(off);
    if (off) setState({ kind: "off" });
    else setRound((n) => n + 1);
  }

  return (
    <div ref={anchor}>
      {state.kind === "off" && (
        <div className="mt-16 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p>{t("off")}</p>
          <Button ref={button} variant="outline" className="h-11" onClick={() => turn(false)}>
            {t("turnOn")}
          </Button>
        </div>
      )}
      {state.kind === "on" && (
        <section aria-labelledby="for-you" className="mt-16">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="for-you" className="text-2xl sm:text-3xl">
                {t("title")}
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("text")}</p>
            </div>
            <Button ref={button} variant="outline" className="h-11" onClick={() => turn(true)}>
              {t("turnOff")}
            </Button>
          </div>
          <ProductGrid products={state.products} belowFold morph={false} />
        </section>
      )}
    </div>
  );
}
