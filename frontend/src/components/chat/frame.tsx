"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "cn";

/** Keeps the input above the phone's keyboard: iOS moves the visible part of the page instead of shrinking it. */
function useKeyboard(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport;
    const el = ref.current;
    if (!view || !el) return;
    const fit = () => {
      // Pinch zoom also changes the visible part: that is not a keyboard.
      if (view.scale > 1.01) return;
      const open = window.innerHeight - view.height > 80;
      el.style.height = open ? `${view.height}px` : "";
      el.style.top = open ? `${view.offsetTop}px` : "";
      el.toggleAttribute("data-keyboard", open);
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [ref]);
}

/** The full-screen chat (#611): a slim header, the messages, and one input bar at the bottom. */
export function ChatFrame({
  title,
  backHref,
  backLabel,
  actions,
  logLabel,
  children,
  composer,
  aside,
  asideLabel,
  scrollKey,
  topKey,
}: {
  title: string;
  backHref: string;
  backLabel: string;
  actions?: ReactNode;
  logLabel: string;
  children?: ReactNode;
  composer?: ReactNode;
  /** What the chat has collected so far, beside the messages on a wide screen; a phone does not show it. */
  aside?: ReactNode;
  asideLabel?: string;
  /** The newest message comes into view whenever this changes. */
  scrollKey?: string;
  /** Changes when messages come in above: what is being read stays where it is. */
  topKey?: string | number;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useKeyboard(frame);
  useLayoutEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [scrollKey]);
  const height = useRef(0);
  useLayoutEffect(() => {
    const el = log.current;
    if (el) el.scrollTop += el.scrollHeight - height.current;
  }, [topKey]);
  useLayoutEffect(() => {
    height.current = log.current?.scrollHeight ?? 0;
  });
  // Photos that load, the keyboard and a growing input change the height: stay at the end if the seller was there.
  useEffect(() => {
    const el = log.current;
    const inner = el?.firstElementChild;
    if (!el || !inner) return;
    let atEnd = true;
    const onScroll = () => {
      atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    const observer = new ResizeObserver(() => {
      height.current = el.scrollHeight;
      if (atEnd) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    observer.observe(inner);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div
      ref={frame}
      data-chat-page=""
      className="group/chat fixed inset-x-0 top-0 z-50 flex h-dvh flex-col bg-background pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
    >
      <header className="border-b bg-card pt-[env(safe-area-inset-top)]">
        <div
          className={cn(
            "mx-auto flex h-14 w-full max-w-3xl items-center gap-1 px-2 sm:px-4",
            aside && "lg:max-w-7xl",
          )}
        >
          <Link
            href={backHref}
            aria-label={backLabel}
            className={buttonVariants({ variant: "ghost", size: "icon", className: "size-11" })}
          >
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-xl">{title}</h1>
          {actions}
        </div>
      </header>
      <div
        className={cn("mx-auto flex min-h-0 w-full flex-1", aside && "lg:max-w-7xl xl:border-x")}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            ref={log}
            role="log"
            aria-label={logLabel}
            aria-live="polite"
            tabIndex={0}
            className="flex-1 overflow-x-hidden overflow-y-auto overscroll-contain bg-muted/60 outline-none [overflow-anchor:none] focus-visible:inset-ring-2 focus-visible:inset-ring-ring/50"
          >
            {/* A short chat is near the thumb on a phone and starts at the top of a larger screen. */}
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-end gap-2 px-3 py-4 sm:px-4 md:justify-start md:py-6">
              {children}
            </div>
          </div>
          {composer && (
            <div className="border-t bg-card pb-[env(safe-area-inset-bottom)] group-data-keyboard/chat:pb-0">
              <div className="mx-auto w-full max-w-3xl px-2 py-2 sm:px-4 md:py-3">{composer}</div>
            </div>
          )}
        </div>
        {aside && (
          <aside
            aria-label={asideLabel}
            tabIndex={0}
            className="hidden w-80 shrink-0 overflow-y-auto border-l bg-card p-5 outline-none focus-visible:inset-ring-2 focus-visible:inset-ring-ring/50 lg:block xl:w-96"
          >
            {aside}
          </aside>
        )}
      </div>
    </div>
  );
}

/** "14:05" in Baku, as the rest of the cabinet shows times. */
const time = (iso: string) =>
  new Date(new Date(iso).getTime() + 4 * 3_600_000).toISOString().slice(11, 16);

/** One message: the seller's on the right, the bot's on the left. */
export function Bubble({
  mine,
  who,
  at,
  state,
  wide,
  children,
}: {
  mine?: boolean;
  /** Read aloud before the text. */
  who: string;
  at?: string;
  /** Sent, sending or failed, after the time. */
  state?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "flex max-w-[85%] min-w-0 flex-col gap-1 rounded-2xl px-3.5 py-2 text-[0.9375rem] leading-snug wrap-anywhere shadow-xs sm:max-w-[75%]",
          mine
            ? "rounded-br-md bg-primary text-primary-foreground"
            : "rounded-bl-md border bg-card text-card-foreground",
          wide && "w-full",
        )}
      >
        <span className="sr-only">{who}: </span>
        {children}
        {(at || state) && (
          <span
            className={cn(
              "flex items-center gap-1 self-end text-[0.6875rem] leading-none tabular-nums",
              mine ? "text-primary-foreground/80" : "text-muted-foreground",
            )}
          >
            {at && <time dateTime={at}>{time(at)}</time>}
            {state}
          </span>
        )}
      </div>
    </div>
  );
}

export function Typing({ label }: { label: string }) {
  return (
    <div className="flex">
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-md border bg-card px-4 py-3">
        <span className="sr-only">{label}</span>
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            aria-hidden
            style={{ animationDelay: `${delay}ms` }}
            className="size-1.5 animate-pulse rounded-full bg-muted-foreground"
          />
        ))}
      </div>
    </div>
  );
}

export type ChipOption = { value: string; label: string; quiet?: boolean };

/** Answers to tap instead of typing. */
export function Chips({
  label,
  options,
  onPick,
}: {
  label: string;
  options: ChipOption[];
  onPick: (option: ChipOption) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2 pt-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onPick(o)}
          className={cn(
            "min-h-11 max-w-full rounded-full border px-4 py-2 text-left text-[0.9375rem] leading-tight font-medium wrap-anywhere transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted",
            o.quiet ? "border-transparent text-muted-foreground" : "border-gold/70 bg-card",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
