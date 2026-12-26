"use client";

import { Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Keeps one filter in the URL; the other parameters stay. */
export function syncParam(name: string, value: string) {
  const sp = new URLSearchParams(window.location.search);
  if (value) sp.set(name, value);
  else sp.delete(name);
  const s = sp.toString();
  window.history.replaceState(null, "", s ? `?${s}` : window.location.pathname);
}

/**
 * Search box and status select of an admin list. Both live in the URL
 * (?q=&status=) through history.replaceState, so a link from the overview opens
 * the filtered list and the server is not asked again on each key.
 */
export function useListFilter<S extends string>(initialQuery: string, initialStatus: S, all: S) {
  const [q, setQ] = useState(initialQuery);
  const [status, setStatus] = useState<S>(initialStatus);

  function sync(nextQ: string, nextStatus: S) {
    syncParam("q", nextQ.trim());
    syncParam("status", nextStatus === all ? "" : nextStatus);
  }

  return {
    q,
    status,
    setQ(v: string) {
      setQ(v);
      sync(v, status);
    },
    setStatus(v: S) {
      setStatus(v);
      sync(q, v);
    },
    clear() {
      setQ("");
      setStatus(all);
      sync("", all);
    },
  };
}

export function ListToolbar<S extends string>({
  filter,
  options,
  labels,
  children,
}: {
  filter: ReturnType<typeof useListFilter<S>>;
  options: readonly { value: S; label: string }[];
  labels: { search: string; status: string };
  /** More <FilterSelect>s of this list. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <SearchBox label={labels.search} value={filter.q} onChange={filter.setQ} />
      <FilterSelect
        label={labels.status}
        value={filter.status}
        options={options}
        onChange={filter.setStatus}
      />
      {children}
    </div>
  );
}

export function SearchBox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative flex-1">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 pl-9"
      />
    </div>
  );
}

export function FilterSelect<S extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: S;
  options: readonly { value: S; label: string }[];
  onChange: (value: S) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium sm:w-56">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as S)}
        className="h-11 rounded-lg border border-input bg-background px-2.5 text-base font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Shown when the filters hide every row. */
export function EmptyFiltered({
  text,
  clearLabel,
  onClear,
}: {
  text: string;
  clearLabel: string;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
      <p>{text}</p>
      <Button type="button" variant="outline" size="lg" onClick={onClear}>
        {clearLabel}
      </Button>
    </div>
  );
}
