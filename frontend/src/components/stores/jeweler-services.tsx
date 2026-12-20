import { HandCoins, MessageCircle, Phone, Wrench } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { serviceLines } from "@/lib/stores/services";
import { whatsappLink } from "@/lib/whatsapp";
import type { JewelerServices } from "@/types/api";
import { cn } from "cn";

/**
 * What a store says it repairs and buys (#401), with call and WhatsApp for the repair contact.
 * The store's own statement, and labelled so: no price, no promise about the work.
 */
export function StoreJewelerServices({
  storeName,
  services,
  className,
}: {
  storeName: string;
  services: JewelerServices;
  className?: string;
}) {
  const t = useTranslations("Stores.jeweler");
  const format = useFormatter();
  const lines = serviceLines(services, t, format);
  const contact = services.repairContact;
  return (
    <div className={cn("flex flex-col gap-3 text-sm", className)}>
      <ul className="flex flex-col gap-1.5">
        {lines.repairs && (
          <li className="flex items-start gap-2">
            <Wrench aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
            {lines.repairs}
          </li>
        )}
        {lines.buys && (
          <li className="flex items-start gap-2">
            <HandCoins aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
            {lines.buys}
          </li>
        )}
      </ul>
      {contact && (
        <div className="flex flex-col gap-2">
          <p className="break-words">
            {contact.name ? t("contactNamed", { name: contact.name }) : t("contact")}{" "}
            <span className="font-medium whitespace-nowrap tabular-nums">{contact.phone}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`tel:${contact.phone}`}
              aria-label={t("callOf", { store: storeName })}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-10 px-4 pointer-coarse:h-11",
              )}
            >
              <Phone aria-hidden />
              {t("call")}
            </a>
            <a
              href={whatsappLink(contact.phone, t("message", { store: storeName }))}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("whatsappOf", { store: storeName })}
              className={cn(buttonVariants(), "h-10 px-4 pointer-coarse:h-11")}
            >
              <MessageCircle aria-hidden />
              {t("whatsapp")}
            </a>
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("note")}</p>
    </div>
  );
}
