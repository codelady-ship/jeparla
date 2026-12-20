import { MessageCircle, QrCode } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CopyLink } from "@/components/share/copy-link";
import { shareLabels } from "@/components/share/share-labels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { shareToWhatsapp } from "@/lib/whatsapp";
import type { ShareLink } from "@/types/share";
import type { MerchantStore } from "@/types/merchant";
import { cn } from "cn";

/**
 * Why the link does not open for customers (it answers 404 until the store is approved), or
 * null when it does. A rejected or blocked store is not "being checked".
 */
export const inactiveKey = (link: ShareLink, store: MerchantStore) =>
  link.active
    ? null
    : store.status === "REJECTED" || store.status === "BLOCKED"
      ? ("inactiveHidden" as const)
      : ("inactive" as const);

/** The store's short link (#100) on the dashboard (#397): copy, WhatsApp, the way to the QR code. */
export async function CatalogLinkCard({ link, store }: { link: ShareLink; store: MerchantStore }) {
  const [t, share] = await Promise.all([getTranslations("Merchant.share"), shareLabels()]);
  const inactive = inactiveKey(link, store);
  return (
    <section
      aria-labelledby="catalog-link"
      className="flex flex-col gap-3 rounded-lg border bg-card p-5"
    >
      <h2 id="catalog-link" className="text-xl">
        {t("cardTitle")}
      </h2>
      <p className="font-mono text-sm break-all">{link.url}</p>
      {inactive && <p className="text-sm text-warning">{t(inactive)}</p>}
      <div className="flex flex-wrap gap-2">
        <CopyLink
          url={link.url}
          label={share.copy}
          copied={share.copied}
          failed={share.copyFailed}
        />
        {link.active && (
          <a
            href={shareToWhatsapp(t("message", { store: store.name }), `${link.url}?ref=whatsapp`)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4 sm:h-10")}
          >
            <MessageCircle aria-hidden />
            {t("sendWhatsapp")}
          </a>
        )}
        <Link
          href="/merchant/share"
          className={cn(buttonVariants({ variant: "ghost" }), "h-11 px-4 sm:h-10")}
        >
          <QrCode aria-hidden />
          {t("cardMore")}
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">{t("bioHint")}</p>
    </section>
  );
}
