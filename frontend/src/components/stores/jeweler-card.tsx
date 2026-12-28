import { MapPin, ShieldCheck } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { isVerified } from "@/components/product/product-card";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import type { StoreSummary } from "@/types/api";
import { StoreJewelerServices } from "./jeweler-services";
import { StoreMonogram } from "./store-card";

/** A store in a list filtered by service (#401): what it repairs or buys and whom to call. */
export function JewelerCard({ store, sellTo }: { store: StoreSummary; sellTo?: string | null }) {
  const t = useTranslations("Stores");
  const tp = useTranslations("Product");
  const format = useFormatter();
  return (
    <article className="flex h-full flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex items-center gap-4">
        <StoreMonogram name={store.name} />
        <div className="flex min-w-0 flex-col items-start gap-1">
          <h2 className="font-sans text-base font-semibold break-words">
            <Link
              href={`/stores/${store.slug}`}
              prefetch={false}
              className="touch-target relative link-underline"
            >
              {store.name}
            </Link>
          </h2>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin aria-hidden className="size-3.5" />
            {store.city}
            {store.distanceKm !== undefined &&
              ` · ${t("distance", {
                km: format.number(Number(store.distanceKm), { maximumFractionDigits: 1 }),
              })}`}
          </p>
          {isVerified(store.verification) && (
            <Badge variant="gold">
              <ShieldCheck aria-hidden />
              {tp("verified")}
            </Badge>
          )}
        </div>
      </div>
      {store.jewelerServices && (
        <StoreJewelerServices
          storeName={store.name}
          services={store.jewelerServices}
          sellTo={sellTo}
        />
      )}
    </article>
  );
}
