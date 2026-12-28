"use client";

import { useCallback, useEffect, useState } from "react";
import { preload, useChunk } from "@/lib/use-chunk";
import type { SearchLabels } from "./search-dialog";
import { SEARCH_TRIGGER, SearchTriggerContent } from "./search-trigger";

const load = () => import("./search-dialog");

/**
 * Header search button. The dialog code (combobox, fetch, keyboard) is a separate
 * chunk: it loads when the visitor points at, focuses or presses the button, or
 * types "/". Keeps every page under the Lighthouse script budget.
 */
export function SearchLauncher({ labels }: { labels: SearchLabels }) {
  const [armed, setArmed] = useState(false);
  const { chunk, request } = useChunk(load);
  const open = useCallback(async () => {
    setArmed(true);
    if (!(await request())) setArmed(false);
  }, [request]);

  useEffect(() => {
    if (armed) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !el.closest("input, textarea, select, [contenteditable]")
      ) {
        e.preventDefault();
        void open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [armed, open]);

  const button = (
    <button
      type="button"
      className={SEARCH_TRIGGER}
      aria-label={labels.open}
      aria-keyshortcuts="/"
      aria-haspopup="dialog"
      onPointerEnter={() => preload(load)}
      onFocus={() => preload(load)}
      onClick={open}
    >
      <SearchTriggerContent label={labels.open} />
    </button>
  );

  if (!armed || !chunk) return button;
  const SearchDialog = chunk.default;
  return <SearchDialog labels={labels} defaultOpen />;
}
