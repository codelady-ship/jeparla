"use client";

import {
  Bell,
  ChartNoAxesColumn,
  Coins,
  Flag,
  FolderTree,
  History,
  ImagePlus,
  Inbox,
  LayoutDashboard,
  MessagesSquare,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
  Stamp,
  Store,
  Ticket,
  UserRound,
  Users,
} from "lucide-react";
import type { ComponentProps } from "react";
import { SectionNav } from "@/components/layout/section-nav";

const ITEMS = [
  { href: "/admin", key: "overview", icon: LayoutDashboard },
  { href: "/admin/notifications", key: "notifications", icon: Bell },
  { href: "/admin/intake", key: "intake", icon: Inbox },
  { href: "/admin/chats", key: "chats", icon: MessagesSquare },
  { href: "/admin/stores", key: "stores", icon: Store },
  { href: "/admin/products", key: "products", icon: PackageCheck },
  { href: "/admin/verification", key: "checks", icon: ShieldCheck },
  { href: "/admin/evidence", key: "evidence", icon: Stamp },
  { href: "/admin/suspensions", key: "suspensions", icon: ShieldAlert },
  { href: "/admin/reports", key: "reports", icon: Flag },
  { href: "/admin/interest", key: "interest", icon: ChartNoAxesColumn },
  { href: "/admin/promo", key: "promo", icon: Ticket },
  { href: "/admin/prices", key: "prices", icon: Coins },
  { href: "/admin/catalog", key: "catalog", icon: FolderTree },
  { href: "/admin/ai-models", key: "aiModels", icon: UserRound },
  { href: "/admin/photos", key: "photos", icon: ImagePlus },
  { href: "/admin/users", key: "users", icon: Users },
  { href: "/admin/audit", key: "audit", icon: History },
] as const;

export type AdminNavKey = (typeof ITEMS)[number]["key"];

/** The sections of the admin panel. */
export function AdminNav(props: Omit<ComponentProps<typeof SectionNav<AdminNavKey>>, "items">) {
  return <SectionNav items={ITEMS} {...props} />;
}
