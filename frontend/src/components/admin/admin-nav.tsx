"use client";

import {
  ChartNoAxesColumn,
  Coins,
  Flag,
  FolderTree,
  History,
  ImagePlus,
  Inbox,
  LayoutDashboard,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
  Stamp,
  Store,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "cn";

const ITEMS = [
  { href: "/admin", key: "overview", icon: LayoutDashboard },
  { href: "/admin/intake", key: "intake", icon: Inbox },
  { href: "/admin/stores", key: "stores", icon: Store },
  { href: "/admin/products", key: "products", icon: PackageCheck },
  { href: "/admin/verification", key: "checks", icon: ShieldCheck },
  { href: "/admin/evidence", key: "evidence", icon: Stamp },
  { href: "/admin/suspensions", key: "suspensions", icon: ShieldAlert },
  { href: "/admin/reports", key: "reports", icon: Flag },
  { href: "/admin/interest", key: "interest", icon: ChartNoAxesColumn },
  { href: "/admin/prices", key: "prices", icon: Coins },
  { href: "/admin/catalog", key: "catalog", icon: FolderTree },
  { href: "/admin/ai-models", key: "aiModels", icon: UserRound },
  { href: "/admin/photos", key: "photos", icon: ImagePlus },
  { href: "/admin/users", key: "users", icon: Users },
  { href: "/admin/audit", key: "audit", icon: History },
] as const;

export type AdminNavKey = (typeof ITEMS)[number]["key"];

/** Section tabs; the current one carries aria-current="page". */
export function AdminNav({
  label,
  labels,
}: {
  label: string;
  labels: Record<AdminNavKey, string>;
}) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // The tabs are wider than the screen: bring the current one into view (only the tab row
  // scrolls sideways, the page does not move).
  useEffect(() => {
    const box = nav.current;
    const tab = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !tab) return;
    const b = box.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    if (r.left < b.left) box.scrollLeft -= b.left - r.left;
    else if (r.right > b.right) box.scrollLeft += r.right - b.right;
  }, [pathname]);
  return (
    <nav ref={nav} aria-label={label} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b">
        {ITEMS.map(({ href, key, icon: Icon }) => {
          const current = href === "/admin" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "-mb-px flex h-11 items-center gap-2 border-b-2 px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  current
                    ? "border-primary font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon aria-hidden className="size-4" />
                {labels[key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
