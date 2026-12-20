import { Gem, HandCoins, Wrench } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { serviceLines } from "@/lib/stores/services";
import type { JewelerServices } from "@/types/api";
import { cn } from "cn";
import { JewelerContact } from "./jeweler-contact";

/**
 * What a store says it repairs, buys (#401) and makes to order (#464), with the jeweler's contact.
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
        {lines.makes && (
          <li className="flex items-start gap-2">
            <Gem aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
            {lines.makes}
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
        <JewelerContact
          contact={contact}
          storeName={storeName}
          message={t("message", { store: storeName })}
        />
      )}
      <p className="text-xs text-muted-foreground">{t("note")}</p>
    </div>
  );
}
