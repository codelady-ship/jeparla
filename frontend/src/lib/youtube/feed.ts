import { cacheLife, cacheTag } from "next/cache";
import { USING_MOCK } from "@/lib/api/mode";
import { parseFeed, type ChannelVideo } from "./parse";

/** Jeparla's own channel, youtube.com/@jeparla_az (#563). The id never changes, the handle may. */
const JEPARLA_CHANNEL = "UCvvyqFXk2c9B-wwX7eVhdQQ";
export const CHANNEL_URL = "https://www.youtube.com/@jeparla_az";

/** One dot per video: more than this does not fit between the arrows on a phone. */
const MAX_VIDEOS = 8;

/** The last list read from each channel, for when YouTube does not answer. */
const lastRead = new Map<string, ChannelVideo[]>();

/**
 * The public feed of the channel: no key, no quota, no cost, the newest 15 public videos. A new
 * upload shows up by itself within about half an hour (this cache plus YouTube's own).
 *
 * It must never throw: Next.js counts an error inside a cached function as an error of the whole
 * page, also when the caller catches it, so the build would stop and the home page answer 500
 * (#567). A failed read gives the last list this server read, or none, and is tried again sooner.
 */
async function readChannel(channel: string): Promise<ChannelVideo[]> {
  "use cache";
  cacheTag("youtube");
  try {
    const res = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel)}`,
      { signal: AbortSignal.timeout(5_000) },
    );
    if (!res.ok) throw new Error(`YouTube feed: ${res.status}`);
    const videos = parseFeed(await res.text()).slice(0, MAX_VIDEOS);
    lastRead.set(channel, videos);
    cacheLife({ stale: 300, revalidate: 900, expire: 86_400 });
    return videos;
  } catch (e) {
    console.error("YouTube feed not read", e);
    cacheLife({ stale: 300, revalidate: 300, expire: 86_400 });
    return lastRead.get(channel) ?? [];
  }
}

/** Newest first; empty when the channel has no video or YouTube does not answer. */
export async function listChannelVideos(): Promise<ChannelVideo[]> {
  // Sample data builds (CI) stay offline unless a channel is named on purpose.
  const channel = process.env.JEPARLA_YOUTUBE_CHANNEL || (USING_MOCK ? null : JEPARLA_CHANNEL);
  return channel ? readChannel(channel) : [];
}
