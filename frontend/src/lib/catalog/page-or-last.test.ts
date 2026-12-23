import { describe, expect, it, vi } from "vitest";
import { pageOrLast } from "./page-or-last";

const list = (total: number) =>
  vi.fn(async (page: number) => ({
    content: Array.from({ length: total }, (_, i) => i).slice(page * 12, page * 12 + 12),
    page,
    size: 12,
    totalElements: total,
    totalPages: Math.ceil(total / 12),
  }));

describe("pageOrLast (#548)", () => {
  it("loads an existing page once", async () => {
    const load = list(20);
    expect((await pageOrLast(1, load)).content).toHaveLength(8);
    expect(load.mock.calls).toEqual([[1]]);
  });

  it("answers with the last page when the wanted one does not exist", async () => {
    const answer = await pageOrLast(98, list(20));
    expect(answer.page).toBe(1);
    expect(answer.content).toHaveLength(8);
  });

  it("does not ask again when the list is empty", async () => {
    const load = list(0);
    expect((await pageOrLast(undefined, load)).content).toEqual([]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
