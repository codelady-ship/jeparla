import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "cn";

export type PagerLabels = {
  pagination: string;
  prev: string;
  next: string;
  /** "Page 2 / 5", already filled in. */
  page: string;
};

/** Previous and next page of a list; nothing for a single page. `page` starts at 0, as in the API. */
export function Pager({
  page,
  totalPages,
  href,
  labels,
}: {
  page: number;
  totalPages: number;
  href: (page: number) => string;
  labels: PagerLabels;
}) {
  if (totalPages < 2) return null;
  const button = cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11");
  return (
    <nav aria-label={labels.pagination} className="flex items-center justify-between gap-3">
      {page > 0 ? (
        <Link href={href(Math.min(page, totalPages) - 1)} prefetch={false} className={button}>
          <ChevronLeft aria-hidden />
          {labels.prev}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-sm text-muted-foreground tabular-nums">{labels.page}</p>
      {page + 1 < totalPages ? (
        <Link href={href(page + 1)} prefetch={false} className={button}>
          {labels.next}
          <ChevronRight aria-hidden />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** The page of ?page=, 0 when missing or not a page number. */
export function pageParam(raw: string | string[] | undefined): number {
  const page = Number(raw);
  return Number.isInteger(page) && page > 0 && page <= 100_000 ? page : 0;
}

/** `path` with the non-empty query values; `page` 0 is left out. */
export function listHref(path: string, query: Record<string, string | number>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) sp.set(key, String(value));
  const s = sp.toString();
  return s ? `${path}?${s}` : path;
}
