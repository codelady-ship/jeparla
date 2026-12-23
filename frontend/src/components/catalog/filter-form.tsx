"use client";

import { useRouter } from "@/i18n/navigation";
import {
  useEffect,
  useRef,
  useTransition,
  type ChangeEvent,
  type FocusEvent,
  type FormEvent,
  type ReactNode,
} from "react";

/** A typed value is applied this long after the last key, or on blur or Enter (#542). */
const TYPING_PAUSE = 700;

const isTyped = (el: EventTarget): el is HTMLInputElement =>
  el instanceof HTMLInputElement && el.type !== "checkbox" && el.type !== "radio";

/** The other end of a range field: minPrice <-> maxPrice. */
function otherEnd(el: HTMLInputElement): HTMLInputElement | null {
  const name = el.name.replace(/^(min|max)(?=[A-Z])/, (end) => (end === "min" ? "max" : "min"));
  const other = name === el.name ? null : el.form?.elements.namedItem(name);
  return other instanceof HTMLInputElement ? other : null;
}

/** Min above max: usually a number still being typed ("5" on the way to "500"). */
function isReversed(el: HTMLInputElement): boolean {
  const other = otherEnd(el);
  if (!other?.value || !el.value) return false;
  const [value, end] = [el, other].map((x) => Number(x.value.replace(",", ".")));
  return el.name.startsWith("min") ? value > end : value < end;
}

/**
 * GET form for catalog filters. Without JavaScript it submits normally; with it, the
 * URL is updated in place (no full reload) and empty fields are left out.
 * `auto` submits on every change (typed fields once the typing pauses); the mobile sheet uses an
 * explicit button instead. `auto="select"` submits only when a list (<select>) changes: choosing
 * a city shows its stores at once (#176), while a text field still waits for the button or Enter.
 * A field without a name is not a filter and never submits.
 */
export function FilterForm({
  action,
  applied,
  auto = false,
  className,
  children,
}: {
  /** Path without locale, e.g. "/products". */
  action: string;
  /**
   * The query the page was rendered for. The fields are uncontrolled, so React leaves them alone
   * when a filter is removed outside the form (a chip, "Clear all", Back): they follow this (#543).
   */
  applied: string;
  auto?: boolean | "select";
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Typed fields that are not in the URL yet. */
  const edited = useRef(new Set<EventTarget>());
  /** Queries this form asked for and has not seen rendered yet, oldest first. */
  const sent = useRef<string[]>([]);
  const shown = useRef(applied);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (shown.current === applied) return;
    shown.current = applied;
    const at = sent.current.lastIndexOf(window.location.search);
    // An answer to an older change of this form: the fields are already ahead of it.
    if (at >= 0 && at < sent.current.length - 1) return;
    sent.current = [];
    // The address changed outside the form: what was half typed belongs to the old one.
    if (at < 0) {
      clearTimeout(timer.current);
      edited.current.clear();
    }
    const query = new URLSearchParams(applied);
    for (const el of form.current?.elements ?? []) {
      if (el instanceof HTMLSelectElement) {
        el.value = query.get(el.name) ?? "";
        // A value that is not in the list shows as "any".
        if (el.selectedIndex < 0) el.value = "";
      } else if (el instanceof HTMLInputElement && el.name && el.type !== "hidden") {
        const values = query.getAll(el.name);
        if (el.type === "checkbox" || el.type === "radio") {
          el.checked = values.length ? values.includes(el.value) : el.value === "";
        } else if (!edited.current.has(el)) {
          el.value = values[0] ?? "";
        }
      }
    }
  }, [applied]);

  function navigate(from: HTMLFormElement, typed = false) {
    clearTimeout(timer.current);
    edited.current.clear();
    const sp = new URLSearchParams();
    new FormData(from).forEach((value, key) => {
      if (typeof value === "string" && value.trim() !== "") sp.append(key, value.trim());
    });
    const q = sp.toString();
    sent.current.push(q && `?${q}`);
    // Typing applies by itself, maybe several times per number: it does not fill the history.
    const go = typed ? router.replace : router.push;
    startTransition(() => go(q ? `${action}?${q}` : action, { scroll: false }));
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    navigate(e.currentTarget);
  }

  function onChange(e: ChangeEvent<HTMLFormElement>) {
    const el: EventTarget & { name?: string } = e.target;
    if (!el.name) return;
    if (isTyped(el)) {
      edited.current.add(el);
      if (auto !== true) return;
      const from = e.currentTarget;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (el.validity.valid && !isReversed(el)) navigate(from, true);
      }, TYPING_PAUSE);
    } else if (auto === true || (auto && el instanceof HTMLSelectElement)) {
      navigate(e.currentTarget);
    }
  }

  function onBlur(e: FocusEvent<HTMLFormElement>) {
    const el: EventTarget = e.target;
    if (auto !== true || edited.current.size === 0 || !isTyped(el) || !el.validity.valid) return;
    // Going on to the other end of the range: the buyer is still correcting it.
    if (e.relatedTarget && e.relatedTarget === otherEnd(el) && isReversed(el)) return;
    navigate(e.currentTarget, true);
  }

  return (
    <form
      ref={form}
      action={action}
      method="get"
      onSubmit={onSubmit}
      onChange={onChange}
      onBlur={onBlur}
      aria-busy={pending}
      className={className}
    >
      {children}
    </form>
  );
}
