"use client";

import { Images, LayoutGrid } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { STORE_TABS, storeTabHref, type StoreTab } from "@/lib/stores/tabs";
import { cn } from "cn";

const ICONS = { catalog: LayoutGrid, posts: Images } as const;

/**
 * The two sections of a store page (#349) as an ARIA tablist. Both panels are server-rendered
 * and stay in the HTML; the closed one is only `hidden`, so the catalog and its product links
 * are always in the page crawlers read at the canonical `/stores/{slug}`. Switching is local
 * (no request) and keeps the address in step (`?tab=posts`, the canonical URL for the
 * catalog). Each tab is also a real link, so the sections work without JavaScript. Keys: Left
 * and Right move between the tabs, Home and End jump to the first and the last.
 */
export function StoreTabs({
  slug,
  initial,
  labels,
  panels,
}: {
  slug: string;
  initial: StoreTab;
  labels: { label: string; posts: string; catalog: string };
  panels: Record<StoreTab, ReactNode>;
}) {
  const [current, setCurrent] = useState<StoreTab>(initial);
  const refs = useRef<Partial<Record<StoreTab, HTMLAnchorElement | null>>>({});

  function open(tab: StoreTab, focus = false) {
    setCurrent(tab);
    if (focus) refs.current[tab]?.focus();
    const url = new URL(window.location.href);
    url.searchParams.delete("postsPage");
    if (tab === "posts") url.searchParams.set("tab", "posts");
    else url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url);
  }

  function onKeyDown(event: KeyboardEvent<HTMLAnchorElement>) {
    const i = STORE_TABS.indexOf(current);
    const last = STORE_TABS.length - 1;
    const next =
      event.key === "ArrowRight"
        ? STORE_TABS[i === last ? 0 : i + 1]
        : event.key === "ArrowLeft"
          ? STORE_TABS[i === 0 ? last : i - 1]
          : event.key === "Home"
            ? STORE_TABS[0]
            : event.key === "End"
              ? STORE_TABS[last]
              : null;
    if (!next) return;
    event.preventDefault();
    open(next, true);
  }

  return (
    <div className="mt-10 flex flex-col gap-6">
      <div role="tablist" aria-label={labels.label} className="flex border-b">
        {STORE_TABS.map((tab) => {
          const Icon = ICONS[tab];
          const selected = tab === current;
          return (
            <Link
              key={tab}
              ref={(el) => {
                refs.current[tab] = el;
              }}
              id={`store-tab-${tab}`}
              role="tab"
              aria-selected={selected}
              aria-controls={`store-panel-${tab}`}
              tabIndex={selected ? 0 : -1}
              href={storeTabHref(slug, tab)}
              prefetch={false}
              scroll={false}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                open(tab);
              }}
              onKeyDown={onKeyDown}
              className={cn(
                "-mb-px flex h-12 flex-1 items-center justify-center gap-2 border-b-2 px-1 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 min-[22.5rem]:text-base sm:flex-none sm:px-4",
                selected
                  ? "border-primary font-semibold text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />
              {labels[tab]}
            </Link>
          );
        })}
      </div>
      {STORE_TABS.map((tab) => (
        <div
          key={tab}
          id={`store-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`store-tab-${tab}`}
          tabIndex={0}
          hidden={tab !== current}
          className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {panels[tab]}
        </div>
      ))}
    </div>
  );
}
