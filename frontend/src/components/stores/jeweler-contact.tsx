import { MessageCircle, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { whatsappLink } from "@/lib/whatsapp";
import type { JewelerServices } from "@/types/api";
import { cn } from "cn";

/** The jeweler's name and number with call and WhatsApp (#401, #464). */
export function JewelerContact({
  contact,
  storeName,
  message,
  selling = false,
}: {
  contact: NonNullable<JewelerServices["repairContact"]>;
  storeName: string;
  /** Prefilled WhatsApp text. */
  message: string;
  /** For a visitor who wants to sell to the store: the store's number, not the jeweler's (#443). */
  selling?: boolean;
}) {
  const t = useTranslations("Stores.jeweler");
  return (
    <div className="flex flex-col gap-2">
      <p className="break-words">
        {selling
          ? t("sell.contact")
          : contact.name
            ? t("contactNamed", { name: contact.name })
            : t("contact")}{" "}
        <span className="font-medium whitespace-nowrap tabular-nums">{contact.phone}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <a
          href={`tel:${contact.phone}`}
          aria-label={t(selling ? "sell.callOf" : "callOf", { store: storeName })}
          className={cn(buttonVariants({ variant: "outline" }), "h-10 px-4 pointer-coarse:h-11")}
        >
          <Phone aria-hidden />
          {t("call")}
        </a>
        <a
          href={whatsappLink(contact.phone, message)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t(selling ? "sell.whatsappOf" : "whatsappOf", { store: storeName })}
          className={cn(buttonVariants(), "h-10 px-4 pointer-coarse:h-11")}
        >
          <MessageCircle aria-hidden />
          {t("whatsapp")}
        </a>
      </div>
    </div>
  );
}
