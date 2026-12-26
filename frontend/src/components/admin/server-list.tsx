"use client";

import { useTranslations } from "next-intl";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type SetStateAction,
} from "react";
import { listHref, Pager } from "@/components/ui/pager";
import { usePathname, useRouter } from "@/i18n/navigation";
import type { Page } from "@/types/api";

/** Typing stops for this long before the server is asked. */
const TYPING_MS = 300;

/**
 * Search box and filter of a list that the API searches and pages (#524, #532): both live in the
 * URL and the server reads the list again, from its first page. Same shape as useListFilter,
 * whose lists are read whole and filtered in the browser.
 */
export function useServerFilter<S extends string>(
  initialQuery: string,
  initialStatus: S,
  /** The filter of a URL without ?status=. */
  fallback: S,
) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const [q, setQ] = useState(initialQuery);
  const [status, setStatus] = useState<S>(initialStatus);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // The URL changed from outside (a menu link, Back): the fields follow it. An answer to what was
  // asked here must not touch them, the admin may already be typing the next letter.
  const served = `${initialStatus} ${initialQuery}`;
  const [seen, setSeen] = useState(served);
  const [asked, setAsked] = useState(served);
  if (served !== seen) {
    setSeen(served);
    if (served !== asked) {
      setAsked(served);
      setQ(initialQuery);
      setStatus(initialStatus);
    }
  }

  function ask(nextQ: string, nextStatus: S) {
    clearTimeout(timer.current);
    const query = nextQ.trim();
    setAsked(`${nextStatus} ${query}`);
    const href = listHref(pathname, {
      q: query,
      status: nextStatus === fallback ? "" : nextStatus,
    });
    startTransition(() => router.replace(href, { scroll: false }));
  }

  return {
    q,
    status,
    setQ(v: string) {
      setQ(v);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => ask(v, status), TYPING_MS);
    },
    setStatus(v: S) {
      setStatus(v);
      ask(q, v);
    },
    clear() {
      setQ("");
      setStatus(fallback);
      ask("", fallback);
    },
  };
}

/** The rows of the served page, changed by decisions until the server sends the next ones. */
export function useServerRows<T>(served: T[]): [T[], Dispatch<SetStateAction<T[]>>] {
  const [rows, setRows] = useState(served);
  const [seen, setSeen] = useState(served);
  if (served !== seen) {
    setSeen(served);
    setRows(served);
  }
  return [rows, setRows];
}

/** Previous and next page with the filters kept. */
export function ListPager({
  path,
  data,
  query,
  status = "",
}: {
  path: string;
  data: Page<unknown>;
  query: string;
  status?: string;
}) {
  const t = useTranslations("Admin.pager");
  return (
    <Pager
      page={data.page}
      totalPages={data.totalPages}
      href={(page) => listHref(path, { q: query, status, page })}
      labels={{
        pagination: t("pagination"),
        prev: t("prev"),
        next: t("next"),
        page: t("page", { page: data.page + 1, total: data.totalPages }),
      }}
    />
  );
}
