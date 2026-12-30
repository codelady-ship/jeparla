"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "cn";

export type SectionNavItem<K extends string> = { href: string; key: K; icon: LucideIcon };

/**
 * The sections of a private area (seller cabinet, admin panel). On a wide screen they are tabs
 * in one row. Below `lg` a row of 13 to 18 tabs hides most of them, so there it is one button
 * with the open section, and the whole list opens under it. The first item is the area's home.
 * The current section carries aria-current="page".
 */
export function SectionNav<K extends string>({
  items,
  label,
  labels,
  badges = {},
}: {
  items: readonly SectionNavItem<K>[];
  label: string;
  labels: Record<K, string>;
  /** Server-rendered extras after a label, e.g. the unread notification count. */
  badges?: Partial<Record<K, ReactNode>>;
}) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const isCurrent = (href: string) =>
    href === items[0].href ? pathname === href : pathname.startsWith(href);
  const now = items.find((i) => isCurrent(i.href)) ?? items[0];

  // The tabs can be wider than the screen: bring the current one into view (only the tab row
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
    <nav
      ref={nav}
      aria-label={label}
      className="lg:overflow-x-auto"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="section-nav-list"
        onClick={() => setOpen((o) => !o)}
        className="flex h-12 w-full items-center gap-2 rounded-lg border bg-card px-4 text-left text-base font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:hidden"
      >
        <now.icon aria-hidden className="size-4 shrink-0 text-gold-text" />
        {/* A long name is cut only after the list's own name has given up its room (#732). */}
        <span className="min-w-0 truncate">{labels[now.key]}</span>
        {!open && (
          <span className="flex shrink-0 items-center gap-1 text-xs">
            {items.map((i) => badges[i.key] && <Fragment key={i.key}>{badges[i.key]}</Fragment>)}
          </span>
        )}
        <span className="ml-auto min-w-0 shrink-[999] truncate pl-2 text-sm font-normal text-muted-foreground">
          {label}
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>
      <ul
        id="section-nav-list"
        className={cn(
          "mt-2 grid-cols-1 gap-1 rounded-lg border bg-card p-2 min-[22.5rem]:grid-cols-2 sm:grid-cols-3 lg:mt-0 lg:flex lg:min-w-max lg:rounded-none lg:border-0 lg:border-b lg:bg-transparent lg:p-0",
          open ? "grid" : "hidden",
        )}
      >
        {items.map(({ href, key, icon: Icon }) => {
          const current = isCurrent(href);
          return (
            <li key={key} className="min-w-0">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-md px-3 py-1.5 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:-mb-px lg:h-11 lg:rounded-none lg:border-b-2 lg:py-0",
                  current
                    ? "bg-muted font-semibold text-foreground lg:border-primary lg:bg-transparent"
                    : "text-muted-foreground hover:text-foreground lg:border-transparent",
                )}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                {labels[key]}
                {badges[key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
