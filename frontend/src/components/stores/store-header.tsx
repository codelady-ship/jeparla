import { AtSign, MapPin, MessageCircle, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { instagramUrl } from "@/lib/merchant/posts";
import { whatsappLink } from "@/lib/whatsapp";
import { cn } from "cn";
import { StoreMonogram } from "./store-card";

/** The top of a store page, the same for a joined store and for a prepared one (#646). */
export function StoreHeader({
  name,
  city,
  marks,
  children,
  visit,
}: {
  name: string;
  city: string | null;
  /** The line of badges and counts under the name. */
  marks: ReactNode;
  children: ReactNode;
  /** The card beside it: `StoreVisitCard`. */
  visit: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-6 border-b pb-8 lg:flex-row lg:items-start lg:justify-between">
      <div className="flex items-start gap-5">
        <StoreMonogram name={name} size="lg" />
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="text-3xl break-words sm:text-4xl">{name}</h1>
          {city && (
            <p className="flex items-center gap-1 text-muted-foreground">
              <MapPin aria-hidden className="size-4" />
              {city}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">{marks}</div>
          {children}
        </div>
      </div>
      {visit}
    </header>
  );
}

export function StoreInstagram({ handle }: { handle: string }) {
  const t = useTranslations("Stores");
  return (
    <a
      href={instagramUrl(handle)}
      target="_blank"
      rel="noopener noreferrer"
      className="touch-target relative flex items-center gap-1 self-start link-underline text-sm"
    >
      <AtSign aria-hidden className="size-4 text-gold-text" />
      {t("instagram", { handle })}
      <span className="sr-only"> {t("instagramNewTab")}</span>
    </a>
  );
}

export function StoreAddress({ address, map }: { address: string; map: string | null }) {
  const t = useTranslations("Stores");
  return (
    <p className="flex items-start gap-2 text-sm">
      <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
      <span>
        {address}
        {map && (
          <>
            <br />
            <a
              href={map}
              target="_blank"
              rel="noopener noreferrer"
              className="link-underline font-medium"
            >
              {t("openMap")}
            </a>
          </>
        )}
      </span>
    </p>
  );
}

/** Where the store is and how to reach it: its phone and the WhatsApp button. */
export function StoreVisitCard({
  storeName,
  phone,
  whatsapp,
  children,
}: {
  storeName: string;
  phone: string | null;
  whatsapp: string | null;
  children: ReactNode;
}) {
  const t = useTranslations("Stores");
  return (
    <section
      aria-labelledby="visit"
      className="flex w-full flex-col gap-3 rounded-lg border p-4 lg:max-w-sm"
    >
      <h2 id="visit" className="text-xl">
        {t("visit")}
      </h2>
      {children}
      {phone && (
        <p className="flex items-center gap-2 text-sm">
          <Phone aria-hidden className="size-4 shrink-0 text-gold-text" />
          <a href={`tel:${phone}`} className="touch-target relative link-underline tabular-nums">
            {phone}
          </a>
        </p>
      )}
      {whatsapp && (
        <a
          href={whatsappLink(whatsapp, t("whatsappMessage", { store: storeName }))}
          target="_blank"
          rel="noopener noreferrer"
          data-keep-clear=""
          className={cn(buttonVariants({ variant: "gold" }), "mt-1 h-10 pointer-coarse:h-11")}
        >
          <MessageCircle aria-hidden />
          {t("whatsapp")}
        </a>
      )}
    </section>
  );
}
