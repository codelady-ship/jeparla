import type { createFormatter } from "next-intl";
import type { JewelerServiceFilter, JewelerServices, StoreSummary } from "@/types/api";

/** "Find a jeweler": the stores that say they repair jewelry (#401), without the locale prefix. */
export const REPAIR_PATH = "/repair";

/** Values of `?service=` on /stores; anything else is no filter. */
export function parseService(value: string | undefined): "repair" | "buy" | undefined {
  return value === "repair" || value === "buy" ? value : undefined;
}

/** Whether the store says it repairs jewelry or buys gold, silver or diamonds. */
export function offersService(
  store: Pick<StoreSummary, "jewelerServices">,
  service: JewelerServiceFilter,
): boolean {
  const s = store.jewelerServices;
  return ((service === "REPAIR" ? s?.repairs : s?.buys) ?? []).length > 0;
}

type LineKey = "repairs" | "buys";
type MaterialKey = `${LineKey}Material.${JewelerServices["buys"][number]}`;

/** The services in plain words ("Repairs gold and silver jewelry"); a part without any is left out. */
export function serviceLines(
  services: JewelerServices | undefined,
  t: ((key: LineKey, values: { items: string }) => string) & ((key: MaterialKey) => string),
  format: Pick<ReturnType<typeof createFormatter>, "list">,
): { repairs?: string; buys?: string } {
  const line = (kind: LineKey) => {
    const materials = services?.[kind] ?? [];
    if (materials.length === 0) return undefined;
    const items = materials.map((m) => t(`${kind}Material.${m}`));
    return t(kind, { items: format.list(items, { type: "conjunction" }) });
  };
  return { repairs: line("repairs"), buys: line("buys") };
}
