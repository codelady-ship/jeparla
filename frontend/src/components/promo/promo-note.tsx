import { Ticket } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";

/** "This store takes the Jeparla promo code" (#399); nothing for a store that did not opt in. */
export async function PromoNote({ storeId }: { storeId: number }) {
  const stores = await api.listPromoStores().catch(() => []);
  const store = stores.find((s) => s.id === storeId);
  if (!store) return null;
  const t = await getTranslations("Promo.note");
  return (
    <p className="flex items-start gap-2 text-sm">
      <Ticket aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
      <span>
        {t("text", { percent: store.percent })}{" "}
        <Link href="/account" prefetch={false} className="link-underline">
          {t("link")}
        </Link>
      </span>
    </p>
  );
}
