import type { Page } from "@/types/api";

/**
 * Loads a 0-based page; past the last one (an old link, or products gone since), the last page
 * instead, so a list that has products never says it has none (#548). `list` finds the page in
 * an answer that holds more than one list.
 */
export async function pageOrLast<T = Page<unknown>>(
  page: number | undefined,
  load: (page: number) => Promise<T>,
  list: (answer: T) => Page<unknown> = (answer) => answer as Page<unknown>,
): Promise<T> {
  const wanted = page ?? 0;
  const answer = await load(wanted);
  const { content, totalPages } = list(answer);
  return content.length === 0 && totalPages > 0 && wanted >= totalPages
    ? load(totalPages - 1)
    : answer;
}
