import {
  ArrowRight,
  BadgePercent,
  Bell,
  CalendarDays,
  Check,
  FileText,
  MessageCircle,
  MessagesSquare,
  PackageCheck,
  PackageX,
  Store,
  Target,
  TrendingDown,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SITE_URL } from "@/i18n/alternates";
import { Link } from "@/i18n/navigation";
import type { Notification, PriceNotificationKind } from "@/lib/api/account";
import { bakuStamp } from "@/lib/baku-time";
import { ReadButton } from "./read-button";
import { notificationHref } from "@/lib/price-alerts";

/** Price (#359) and stock notifications (#360) and store news (#365) get their own mark; the rest keep the bell. */
const ICONS: Partial<Record<PriceNotificationKind | (string & {}), typeof Bell>> = {
  PRICE_DROPPED: TrendingDown,
  PRICE_TARGET_REACHED: Target,
  PRICE_DISCOUNT_TODAY: BadgePercent,
  PRICE_DISCOUNT_ENDS: BadgePercent,
  HOLIDAY_COMING: CalendarDays,
  PRODUCT_OUT_OF_STOCK: PackageX,
  PRODUCT_BACK_IN_STOCK: PackageCheck,
  STORE_NEW_PRODUCT: Store,
  ADMIN_STORE_APPLIED: Store,
  ADMIN_PRODUCTS_SENT: PackageCheck,
  ADMIN_PRODUCTS_RESENT: PackageCheck,
  ADMIN_DOCUMENT_SENT: FileText,
  ADMIN_CHAT_WRITTEN: MessagesSquare,
  ADMIN_TEAM_CHAT: MessageCircle,
  TEAM_CHAT_ANSWERED: MessageCircle,
};

/**
 * Notifications as the backend wrote them, in the reader's language when they were made
 * (#138); a link inside this site opens in the visitor's current language.
 */
export function NotificationItems({
  items,
  labels,
}: {
  items: Notification[];
  labels: {
    unread: string;
    open: string;
    /** Admin list (#633): the decision was made, and a row read by itself. */
    handled?: string;
    read?: string;
    readNamed?: (title: string) => string;
    count?: (count: number, kind: string) => string;
  };
}) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((n) => {
        const Icon = ICONS[n.kind] ?? Bell;
        const href = notificationHref(n.link, SITE_URL);
        return (
          <li key={n.id} className="flex gap-3 rounded-lg border bg-card p-4">
            <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{n.title}</p>
                {!n.readAt && <Badge variant="gold">{labels.unread}</Badge>}
                {n.handled && labels.handled && (
                  <Badge variant="outline">
                    <Check aria-hidden />
                    {labels.handled}
                  </Badge>
                )}
                {(n.count ?? 1) > 1 && labels.count && (
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {labels.count(n.count!, n.kind)}
                  </span>
                )}
              </div>
              <p className="text-sm whitespace-pre-line text-muted-foreground">{n.body}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <time dateTime={n.createdAt} className="text-xs text-muted-foreground tabular-nums">
                  {bakuStamp(n.createdAt)}
                </time>
                {href && (
                  <Link
                    href={href}
                    prefetch={false}
                    className="inline-flex items-center gap-1 link-underline text-sm font-medium"
                  >
                    {labels.open}
                    <ArrowRight aria-hidden className="size-4" />
                  </Link>
                )}
                {!n.readAt && labels.read && (
                  <ReadButton
                    id={n.id}
                    label={labels.read}
                    name={labels.readNamed?.(n.title) ?? labels.read}
                  />
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
