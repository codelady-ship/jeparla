"use client";

import { Menu } from "lucide-react";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { preload, useChunk } from "@/lib/use-chunk";
import { cn } from "cn";
import type { MobileNavProps } from "./mobile-nav-sheet";

const load = () => import("./mobile-nav-sheet");

/**
 * Phone menu button. The sheet (dialog, focus trap, portal) is a separate chunk that
 * loads when the button is touched, pointed at or focused, so it is not part of the
 * first page load (#160, mobile blocking time). Labels come translated from the server.
 */
export function MobileNav({ items, groups, labels }: MobileNavProps) {
  const [armed, setArmed] = useState(false);
  const { chunk, request } = useChunk(load);
  const open = async () => {
    setArmed(true);
    if (!(await request())) setArmed(false);
  };

  const button = (
    <button
      type="button"
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "lg:hidden")}
      aria-label={labels.menu}
      aria-haspopup="dialog"
      onPointerDown={() => preload(load)}
      onPointerEnter={() => preload(load)}
      onFocus={() => preload(load)}
      onClick={open}
    >
      <Menu aria-hidden />
    </button>
  );

  if (!armed || !chunk) return button;
  const Sheet = chunk.default;
  return <Sheet items={items} groups={groups} labels={labels} defaultOpen />;
}
