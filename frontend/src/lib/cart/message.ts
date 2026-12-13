import type { ProductSummary } from "@/types/api";

/** Products of one store, in the order the buyer added them. */
export type CartGroup<P extends Pick<ProductSummary, "store">> = {
  store: P["store"];
  items: P[];
};

/** Groups cart products by store; stores come in the order their first product appears. */
export function groupByStore<P extends Pick<ProductSummary, "store">>(
  products: readonly P[],
): CartGroup<P>[] {
  const groups = new Map<number, CartGroup<P>>();
  for (const p of products) {
    const group = groups.get(p.store.id);
    if (group) group.items.push(p);
    else groups.set(p.store.id, { store: p.store, items: [p] });
  }
  return [...groups.values()];
}

/**
 * A long list would make the wa.me link too long for some phones; past this many items the
 * message names the rest by count only.
 */
export const MAX_MESSAGE_ITEMS = 20;

/**
 * The prefilled WhatsApp text for one store: a greeting, one numbered line per product (each
 * line already carries the name, price and link), a "and N more" line when cut, and a closing
 * question. All wording comes from the message files.
 */
export function cartMessage({
  intro,
  lines,
  more,
  outro,
}: {
  intro: string;
  lines: readonly string[];
  /** Text for the products left out, given their count. */
  more: (count: number) => string;
  outro: string;
}): string {
  const shown = lines.slice(0, MAX_MESSAGE_ITEMS).map((line, i) => `${i + 1}. ${line}`);
  const rest = lines.length - shown.length;
  return [intro, "", ...shown, ...(rest > 0 ? [more(rest)] : []), "", outro].join("\n");
}
