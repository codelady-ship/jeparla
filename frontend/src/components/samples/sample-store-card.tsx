import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { StoreMonogram } from "@/components/stores/store-card";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import type { SampleStore } from "@/types/sample";

export function SampleStoreCard({ store }: { store: SampleStore }) {
  const t = useTranslations("Samples");
  const ts = useTranslations("Stores");
  return (
    <article className="relative flex h-full flex-col gap-3 rounded-lg border bg-card p-4 transition-colors hover:bg-muted/50">
      <div className="flex items-center gap-4">
        <StoreMonogram name={store.name} />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="truncate font-sans text-base font-semibold">
            <Link
              href={`/stores/${store.slug}`}
              prefetch={false}
              className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
            >
              {store.name}
            </Link>
          </h3>
          {store.city && (
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin aria-hidden className="size-3.5" />
              {store.city}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {ts("productCount", { count: store.products.length })}
            <Badge variant="secondary">{t("badge")}</Badge>
          </div>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{t("notice")}</p>
    </article>
  );
}
