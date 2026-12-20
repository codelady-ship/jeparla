"use client";

import { Clock } from "lucide-react";
import { useSyncExternalStore } from "react";
import { DAYS, openState, type DayNames } from "@/lib/opening-hours";
import { cn } from "cn";

export type StoreStatusLabels = {
  open: string;
  /** Raw templates with {time} and {day}. */
  closedToday: string;
  closedTomorrow: string;
  closedOn: string;
  /** Left out on store cards (#116), where the line stays short. */
  closedHint?: string;
  days: DayNames;
};

// The current minute, so the status refreshes while the page stays open.
const subscribe = (onChange: () => void) => {
  const timer = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(timer);
};
const minute = () => Math.floor(Date.now() / 60_000);
// Server and first client render show no text: the time is only known in the browser.
const noMinute = () => null;

const fill = (template: string, time: string, day: string) =>
  template.replace("{time}", time).replace("{day}", day);

/**
 * "Open now" or "closed, opens at ..." in Baku time. The WhatsApp button works either way.
 *
 * The line keeps the height of its longest text from the first paint on. It used to appear
 * after hydration and push the buttons below it away from a press in progress (#436).
 */
export function StoreOpenStatus({
  openingHours,
  labels,
  className,
}: {
  openingHours: string;
  labels: StoreStatusLabels;
  className?: string;
}) {
  const now = useSyncExternalStore(subscribe, minute, noMinute);
  // Whether the hours can be read does not depend on the time, so the server knows it too.
  const state = openState(openingHours, new Date((now ?? 0) * 60_000));
  if (!state) return null;

  let text = labels.open;
  if (!state.open) {
    const at = state.opensAt;
    if (!at) return null;
    const template =
      at.inDays === 0
        ? labels.closedToday
        : at.inDays === 1
          ? labels.closedTomorrow
          : labels.closedOn;
    text = fill(template, at.time, labels.days[DAYS[at.day]]);
  }
  const longestDay = Object.values(labels.days).reduce((a, b) => (b.length > a.length ? b : a));

  return (
    <p className={cn("flex items-start gap-2 text-sm text-muted-foreground", className)}>
      <Clock
        aria-hidden
        className={cn(
          "mt-0.5 size-4 shrink-0",
          now === null ? "invisible" : state.open && "text-success",
        )}
      />
      <span className="grid">
        {/* Holds the space. Drawn from an attribute, so the HTML never claims "closed". */}
        <span aria-hidden className="invisible col-start-1 row-start-1">
          <span
            data-text={fill(labels.closedOn, "00:00", longestDay)}
            className="block before:content-[attr(data-text)]"
          />
          {labels.closedHint && (
            <span
              data-text={labels.closedHint}
              className="block before:content-[attr(data-text)]"
            />
          )}
        </span>
        {now !== null && (
          <span className="col-start-1 row-start-1">
            {text}
            {!state.open && labels.closedHint && <span className="block">{labels.closedHint}</span>}
          </span>
        )}
      </span>
    </p>
  );
}
