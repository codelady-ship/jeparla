import type { createFormatter } from "next-intl";
import type { JewelerServiceFilter, JewelerServices, StoreSummary } from "@/types/api";

/** "Find a jeweler": the stores that say they repair jewelry (#401), without the locale prefix. */
export const REPAIR_PATH = "/repair";

/** Values of `?service=` on /stores; anything else is no filter. */
export function parseService(value: string | undefined): "repair" | "buy" | "make" | undefined {
  return value === "repair" || value === "buy" || value === "make" ? value : undefined;
}

const LISTS = { REPAIR: "repairs", BUY: "buys", MAKE: "makes" } as const;

/** Whether the store says it repairs jewelry, buys gold, silver or diamonds, or makes jewelry to order. */
export function offersService(
  store: Pick<StoreSummary, "jewelerServices">,
  service: JewelerServiceFilter,
): boolean {
  return (store.jewelerServices?.[LISTS[service]] ?? []).length > 0;
}

/**
 * Stores that make gold jewelry to order, for a bijouterie piece (#464): the piece's own store first,
 * then stores of its city, then the rest. No paid placement takes part.
 */
export function goldMakers<T extends Pick<StoreSummary, "id" | "city" | "jewelerServices">>(
  stores: T[],
  own: Pick<StoreSummary, "id" | "city">,
  limit: number,
): T[] {
  const place = (s: T) => (s.id === own.id ? 0 : s.city === own.city ? 1 : 2);
  return stores
    .filter((s) => s.jewelerServices?.makes?.includes("GOLD") && s.jewelerServices.repairContact)
    .sort((a, b) => place(a) - place(b) || a.id - b.id)
    .slice(0, limit);
}

type LineKey = "repairs" | "buys" | "makes";
type MaterialKey = `${LineKey}Material.${JewelerServices["buys"][number]}`;

/** The services in plain words ("Repairs gold and silver jewelry"); a part without any is left out. */
export function serviceLines(
  services: JewelerServices | undefined,
  t: ((key: LineKey, values: { items: string }) => string) & ((key: MaterialKey) => string),
  format: Pick<ReturnType<typeof createFormatter>, "list">,
): { repairs?: string; buys?: string; makes?: string } {
  const line = (kind: LineKey) => {
    const materials = services?.[kind] ?? [];
    if (materials.length === 0) return undefined;
    const items = materials.map((m) => t(`${kind}Material.${m}`));
    return t(kind, { items: format.list(items, { type: "conjunction" }) });
  };
  return { repairs: line("repairs"), buys: line("buys"), makes: line("makes") };
}
