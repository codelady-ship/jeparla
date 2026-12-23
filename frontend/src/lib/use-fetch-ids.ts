"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

type Result<T> = { key: string; data?: T[]; error?: boolean };
export type IdsState<T> =
  | { status: "loading" }
  | { status: "error"; retry: () => void }
  | { status: "done"; data: T[]; gone: number };

const noop = () => () => {};

/** The list routes look up at most this many ids; later ones were never asked for. */
const MAX_ASKED = 100;

/**
 * Loads `${url}?ids=` for ids kept in localStorage. Loading until hydrated (the
 * server cannot see localStorage), then while the current id set is in flight.
 *
 * `lost` cleans the list: ids a successful answer leaves out are no longer on sale, and nothing on
 * the page could remove them (#546). They are passed to `lost.drop`, and `gone` says how many so
 * far. A failed call drops nothing. Pass a constant, or nothing for a list that needs no cleaning.
 */
export function useFetchIds<T>(
  url: string,
  ids: readonly number[],
  lost?: { idOf: (item: T) => number; drop: (ids: readonly number[]) => void },
): IdsState<T> {
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const key = ids.join(",");
  const [result, setResult] = useState<Result<T>>({ key: "" });
  const [attempt, setAttempt] = useState(0);
  const [gone, setGone] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!hydrated || key === "") return;
    const ctrl = new AbortController();
    fetch(`${url}?ids=${key}`, { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<T[]>;
      })
      .then((data) => {
        if (!lost) return setResult({ key, data });
        const asked = key.split(",").map(Number);
        const found = new Set(data.map(lost.idOf));
        const missing = asked.slice(0, MAX_ASKED).filter((id) => !found.has(id));
        // The answer also holds for the list without them: no second loading state.
        setResult({ key: asked.filter((id) => !missing.includes(id)).join(","), data });
        if (missing.length === 0) return;
        setGone((n) => n + missing.length);
        lost.drop(missing);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setResult({ key, error: true });
      });
    return () => ctrl.abort();
  }, [url, key, hydrated, attempt, lost]);

  if (!hydrated) return { status: "loading" };
  if (key === "") return { status: "done", data: [], gone };
  if (result.key !== key) return { status: "loading" };
  if (result.error)
    return {
      status: "error",
      retry: () => {
        setResult({ key: "" });
        retry();
      },
    };
  return { status: "done", data: result.data ?? [], gone };
}
