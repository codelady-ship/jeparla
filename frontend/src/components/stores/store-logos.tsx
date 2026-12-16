import { getTranslations } from "next-intl/server";
import { api } from "@/lib/api";
import { LogoStrip } from "./logo-strip";

/** Logos of the approved stores (#402); nothing until ten stores have joined. */
export async function StoreLogos() {
  const [stats, stores] = await Promise.all([
    api.getSiteStats().catch(() => null),
    api.listStores().catch(() => []),
  ]);
  const logos = stores.flatMap(({ id, slug, name, logoUrl }) =>
    logoUrl ? [{ id, slug, name, logoUrl }] : [],
  );
  if (!stats || stats.stores === null || logos.length === 0) return null;
  const t = await getTranslations("Stores.logos");
  return (
    <LogoStrip logos={logos} labels={{ title: t("title"), pause: t("pause"), play: t("play") }} />
  );
}
