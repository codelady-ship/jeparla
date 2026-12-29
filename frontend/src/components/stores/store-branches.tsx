import { ChevronDown, MapPin, MessageCircle, Phone, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { mapHref } from "@/lib/geo/map-link";
import { whatsappLink } from "@/lib/whatsapp";
import type { Store } from "@/types/api";
import { cn } from "cn";

type Place = {
  title: string;
  address: string;
  map: string | null;
  contactName?: string | null;
  phone: string;
  whatsapp: string | null;
};

/**
 * The address part of a store with branches (#474): opens to the main address and every branch, each with
 * its manager and a number to call. Native <details>: works with the keyboard and without JavaScript.
 */
export function StoreBranches({ store }: { store: Store }) {
  const t = useTranslations("Stores");
  const branches = store.branches ?? [];
  const places: Place[] = [
    {
      title: t("branches.main"),
      address: `${store.address}, ${store.city}`,
      map: mapHref(store.geo, store.address),
      contactName: store.contactName,
      phone: store.phone || store.whatsapp,
      whatsapp: store.whatsapp,
    },
    ...branches.map((b, i) => ({
      title: b.name ?? t("branches.branch", { n: i + 1 }),
      address: `${b.address}, ${b.city}`,
      map: mapHref(null, `${b.address}, ${b.city}`),
      contactName: b.contactName,
      phone: b.phone,
      whatsapp: b.hasWhatsapp ? b.phone : null,
    })),
  ];
  return (
    <details className="group text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <MapPin aria-hidden className="size-4 shrink-0 text-gold-text" />
        <span className="min-w-0 flex-1">
          <span className="block break-words">{store.address}</span>
          <span className="font-medium">{t("branches.all", { count: places.length })}</span>
        </span>
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <ul className="mt-2 flex flex-col divide-y border-t">
        {places.map((p, i) => (
          <li key={i} className="flex flex-col gap-2 py-4 last:pb-1">
            <h3 className="text-base font-medium break-words">{p.title}</h3>
            <p className="break-words">
              {p.address}
              {p.map && (
                <>
                  <br />
                  <a
                    href={p.map}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("openMapOf", { store: p.title })}
                    className="touch-target relative link-underline font-medium"
                  >
                    {t("openMap")}
                  </a>
                </>
              )}
            </p>
            <p className="flex items-start gap-2 break-words">
              <User aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
              <span className="min-w-0">
                {p.contactName && (
                  <span className="block">{t("branches.manager", { name: p.contactName })}</span>
                )}
                <span className="whitespace-nowrap tabular-nums">{p.phone}</span>
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={`tel:${p.phone}`}
                aria-label={t("branches.callOf", { place: p.title })}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-10 px-4 pointer-coarse:h-11",
                )}
              >
                <Phone aria-hidden />
                {t("branches.call")}
              </a>
              {p.whatsapp && (
                <a
                  href={whatsappLink(p.whatsapp, t("whatsappMessage", { store: store.name }))}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("branches.whatsappOf", { place: p.title })}
                  className={cn(buttonVariants(), "h-10 px-4 pointer-coarse:h-11")}
                >
                  <MessageCircle aria-hidden />
                  {t("branches.whatsapp")}
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
