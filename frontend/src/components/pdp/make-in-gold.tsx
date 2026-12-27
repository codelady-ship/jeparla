import { Gem } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { JewelerContact } from "@/components/stores/jeweler-contact";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { goldMakers } from "@/lib/stores/services";
import type { Store } from "@/types/api";

const SHOWN = 3;

/**
 * On a bijouterie piece (#464): jewelers who say they make gold jewelry to order, with the number to
 * ask for a similar piece. It says that this piece is not gold and promises no price or time. Nothing
 * is shown while no store offers it.
 */
export async function MakeInGold({
  store,
  product,
  url,
  materialLabel = false,
}: {
  store: Pick<Store, "id" | "city">;
  product: string;
  url: string;
  /** The texts do not say "bijouterie" (#592). */
  materialLabel?: boolean;
}) {
  const makers = goldMakers(await api.listStores().catch(() => []), store, SHOWN);
  if (makers.length === 0) return null;
  const t = await getTranslations("Pdp.makeInGold");
  return (
    <section aria-labelledby="make-in-gold" className="rounded-lg border p-4 text-sm">
      <h2 id="make-in-gold" className="flex items-start gap-2 text-base font-semibold">
        <Gem aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-text" />
        {t("title")}
      </h2>
      <p className="mt-1 text-muted-foreground">{t(materialLabel ? "metalText" : "text")}</p>
      <ul className="mt-3 divide-y">
        {makers.map((s) => (
          <li key={s.id} className="flex flex-col gap-1 py-3">
            <p className="wrap-anywhere">
              <Link
                href={`/stores/${s.slug}`}
                prefetch={false}
                className="touch-target relative link-underline font-medium"
              >
                {s.name}
              </Link>
              <span className="text-muted-foreground">{` · ${s.city}`}</span>
              {s.id === store.id && (
                <span className="text-muted-foreground">{` · ${t("sameStore")}`}</span>
              )}
            </p>
            <JewelerContact
              contact={s.jewelerServices!.repairContact!}
              storeName={s.name}
              message={t(materialLabel ? "metalMessage" : "message", { product, url })}
            />
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">{t("note")}</p>
      <Link
        href="/stores?service=make"
        prefetch={false}
        className="touch-target relative mt-3 inline-block link-underline font-medium"
      >
        {t("all")}
      </Link>
    </section>
  );
}
