import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { similarTo } from "./similar";

afterEach(() => vi.restoreAllMocks());

describe("what similar pieces are chosen from (#405)", () => {
  it("asks for the piece's own kind and metal, not for the newest of everything", async () => {
    const { content } = await api.listProducts({ metal: "GOLD", size: 1 });
    const list = vi.spyOn(api, "listProducts");
    const found = await similarTo(content[0]);
    const category = (await api.listCategories()).find((c) => c.id === content[0].categoryId)!.slug;
    expect(list.mock.calls.map(([f]) => f)).toEqual([
      { category, metal: "GOLD", size: 96 },
      { metal: "GOLD", size: 96 },
      { category, size: 96 },
    ]);
    expect(new Set(found.map((p) => p.id)).size).toBe(found.length);
    expect(found.every((p) => p.metal === "GOLD" || p.categoryId === content[0].categoryId)).toBe(
      true,
    );
  });

  it("asks by material for bijouterie", async () => {
    const list = vi.spyOn(api, "listProducts");
    await similarTo({ categoryId: -1, materialKind: "FASHION", material: "PEARL", metal: null });
    expect(list.mock.calls.map(([f]) => f)).toEqual([{ material: ["PEARL"], size: 96 }]);
  });
});
