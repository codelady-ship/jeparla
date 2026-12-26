import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

const FEED = `<?xml version="1.0"?><feed><entry><yt:videoId>dQw4w9WgXcQ</yt:videoId>
<title>Clip</title><published>2026-12-20T10:00:00+00:00</published></entry></feed>`;

describe("listChannelVideos when YouTube fails (#567)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("JEPARLA_YOUTUBE_CHANNEL", "UCtest");
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it.each([
    ["500", () => Promise.resolve(new Response("", { status: 500 }))],
    ["404", () => Promise.resolve(new Response("", { status: 404 }))],
    ["a timeout", () => Promise.reject(new DOMException("timed out", "TimeoutError"))],
  ])("gives no videos instead of an error on %s", async (_, answer) => {
    fetchMock.mockImplementation(answer);
    const { listChannelVideos } = await import("./feed");
    await expect(listChannelVideos()).resolves.toEqual([]);
  });

  it("keeps the last list it read, and reads the feed again later", async () => {
    const { listChannelVideos } = await import("./feed");
    fetchMock.mockResolvedValueOnce(new Response(FEED));
    const videos = await listChannelVideos();
    expect(videos).toHaveLength(1);
    fetchMock.mockResolvedValueOnce(new Response("", { status: 500 }));
    await expect(listChannelVideos()).resolves.toEqual(videos);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
