export type ChannelVideo = {
  id: string;
  title: string;
  /** A vertical 9:16 Short; the feed links it as /shorts/<id>. */
  short: boolean;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

/** Reads the few fields we need from YouTube's Atom feed; an entry without a valid id is skipped. */
export function parseFeed(xml: string): ChannelVideo[] {
  return xml
    .split("<entry>")
    .slice(1)
    .flatMap((entry) => {
      const id = /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(entry)?.[1];
      const title = /<title>([\s\S]*?)<\/title>/.exec(entry)?.[1];
      if (!id || !title) return [];
      return [{ id, title: decode(title).trim(), short: entry.includes(`/shorts/${id}`) }];
    });
}
