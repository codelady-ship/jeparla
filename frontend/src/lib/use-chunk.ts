import { useCallback, useEffect, useState } from "react";

const RETRY_AFTER_MS = 800;

/** Starts loading a chunk early. A failure is ignored: the press that needs it asks again. */
export const preload = (load: () => Promise<unknown>) => {
  load().catch(() => {});
};

/**
 * Code that a press needs, as its own chunk (#429). `React.lazy` throws when the file does not arrive (a weak
 * connection, a new deploy) and the whole page turns into the error page; here the page stays as it is, the load is
 * tried once more, and the next press can ask again. `request` resolves to whether the chunk is there. `load` must
 * be a stable function (module scope).
 */
export function useChunk<T>(load: () => Promise<T>) {
  const [chunk, setChunk] = useState<T | null>(null);
  const request = useCallback(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
      try {
        const loaded = await load();
        setChunk(() => loaded);
        return true;
      } catch {
        // Tried again, or by the next press.
      }
    }
    return false;
  }, [load]);
  return { chunk, request };
}

/** Code that loads by itself once `wanted`; null until it is there, so without it only this block is missing. */
export function useOwnChunk<T>(load: () => Promise<T>, wanted = true): T | null {
  const { chunk, request } = useChunk(load);
  useEffect(() => {
    if (wanted) void request();
  }, [wanted, request]);
  return chunk;
}
