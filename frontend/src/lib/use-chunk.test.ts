import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { preload, useChunk } from "./use-chunk";

describe("useChunk (#429)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const ask = async (request: () => Promise<boolean>) => {
    let there = false;
    await act(async () => {
      const asked = request();
      await vi.runAllTimersAsync();
      there = await asked;
    });
    return there;
  };

  it("tries once more by itself", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue("dialog");
    const { result } = renderHook(() => useChunk<string>(load));
    expect(await ask(result.current.request)).toBe(true);
    expect(result.current.chunk).toBe("dialog");
  });

  it("does not throw when the file never comes, and the next press can load it", async () => {
    const load = vi.fn().mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useChunk<string>(load));
    expect(await ask(result.current.request)).toBe(false);
    expect(result.current.chunk).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);

    load.mockResolvedValue("dialog");
    expect(await ask(result.current.request)).toBe(true);
    expect(result.current.chunk).toBe("dialog");
  });

  it("ignores a failed preload", async () => {
    const load = vi.fn().mockRejectedValue(new Error("offline"));
    preload(load);
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledOnce();
  });
});
