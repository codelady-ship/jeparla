"use client";

import { useRef, type PointerEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "cn";
import type { MetalType } from "@/types/api";

const ORDER: MetalType[] = ["GOLD", "SILVER", "PLATINUM", "PALLADIUM"];

/**
 * Same design in another metal (owner decision 2026-11-25): the store linked this product with
 * one in another metal, and each keeps its own photos, on-model image and prices. Two plain
 * links: the current metal is marked aria-current, the other opens its page. On a phone a
 * sideways swipe across the switch towards the other metal opens it too, like moving a toggle.
 */
export function MetalSwitch({
  metal,
  sibling,
  label,
  names,
}: {
  metal: MetalType;
  sibling: { slug: string; metal: MetalType };
  /** Name of the navigation, e.g. "Bu dizayn başqa metalda". */
  label: string;
  names: Record<MetalType, string>;
}) {
  const router = useRouter();
  const startX = useRef<number | null>(null);
  const href = `/products/${sibling.slug}`;
  const items = [
    { metal, href: null },
    { metal: sibling.metal, href },
  ].sort((a, b) => ORDER.indexOf(a.metal) - ORDER.indexOf(b.metal));
  // The other metal sits on the right when it comes later in the order.
  const otherOnRight = items[1].href !== null;

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === "touch") startX.current = e.clientX;
  }
  function onPointerUp(e: PointerEvent) {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 40 && dx > 0 === otherOnRight) router.push(href);
  }

  // `relative` keeps the 44px hit area (touch-target ::after) on the pill; without it the area grows to the
  // nearest positioned ancestor and taps on the price, gallery or WhatsApp open the other metal.
  const pill =
    "touch-target relative inline-flex min-w-20 items-center justify-center rounded-full px-4 py-1.5 text-sm font-medium";
  return (
    <nav aria-label={label}>
      <ul
        className="inline-flex touch-pan-y gap-1 rounded-full border bg-background p-1 select-none"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (startX.current = null)}
      >
        {items.map((item) => (
          <li key={item.metal}>
            {item.href === null ? (
              <span aria-current="page" className={cn(pill, "bg-primary text-primary-foreground")}>
                {names[item.metal]}
              </span>
            ) : (
              <Link
                href={item.href}
                prefetch={false}
                className={cn(
                  pill,
                  "outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50",
                )}
              >
                {names[item.metal]}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
