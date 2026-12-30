"use client";

import {
  BadgePercent,
  Bell,
  MessagesSquare,
  Clapperboard,
  FileCheck,
  FileUp,
  LayoutDashboard,
  Calculator,
  ChartNoAxesColumn,
  Package,
  Share2,
  Store,
  Ticket,
} from "lucide-react";
import type { ComponentProps } from "react";
import { SectionNav } from "@/components/layout/section-nav";

const ITEMS = [
  { href: "/merchant", key: "dashboard", icon: LayoutDashboard },
  { href: "/merchant/products", key: "products", icon: Package },
  { href: "/merchant/pricing", key: "pricing", icon: BadgePercent },
  { href: "/merchant/import", key: "import", icon: FileUp },
  { href: "/merchant/posts", key: "posts", icon: Clapperboard },
  { href: "/merchant/interest", key: "interest", icon: ChartNoAxesColumn },
  { href: "/merchant/crm", key: "crm", icon: Calculator },
  { href: "/merchant/promo", key: "promo", icon: Ticket },
  { href: "/merchant/share", key: "share", icon: Share2 },
  { href: "/merchant/profile", key: "profile", icon: Store },
  { href: "/merchant/documents", key: "documents", icon: FileCheck },
  { href: "/merchant/jeparla", key: "jeparla", icon: MessagesSquare },
  { href: "/merchant/notifications", key: "notifications", icon: Bell },
] as const;

type MerchantNavKey = (typeof ITEMS)[number]["key"];

/** The sections of the seller cabinet. */
export function MerchantNav(
  props: Omit<ComponentProps<typeof SectionNav<MerchantNavKey>>, "items">,
) {
  return <SectionNav items={ITEMS} {...props} />;
}
