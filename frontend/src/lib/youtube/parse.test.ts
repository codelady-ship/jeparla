import { describe, expect, it } from "vitest";
import { parseFeed } from "./parse";

const entry = (id: string, title: string, path: string) => `<entry>
  <id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId>
  <title>${title}</title>
  <link rel="alternate" href="https://www.youtube.com/${path}"/>
</entry>`;
const feed = (...entries: string[]) =>
  `<?xml version="1.0"?><feed><title>Jeparla</title>${entries.join("")}</feed>`;

describe("YouTube channel feed (#563)", () => {
  it("reads id, title and shape in the feed's order", () => {
    const xml = feed(
      entry("abcdefghij1", "Əyar &amp; çəki &#39;585&#39;", "shorts/abcdefghij1"),
      entry("abc-_fghij2", "Uzun video", "watch?v=abc-_fghij2"),
    );
    expect(parseFeed(xml)).toEqual([
      { id: "abcdefghij1", title: "Əyar & çəki '585'", short: true },
      { id: "abc-_fghij2", title: "Uzun video", short: false },
    ]);
  });
  it("gives nothing for an empty channel, an error page or an unusable id", () => {
    expect(parseFeed(feed())).toEqual([]);
    expect(parseFeed("<html><title>Error 404</title></html>")).toEqual([]);
    expect(parseFeed(feed(entry('x"><script>', "Pis", "watch")))).toEqual([]);
  });
});
