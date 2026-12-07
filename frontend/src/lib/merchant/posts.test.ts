import { describe, expect, it } from "vitest";
import {
  captionTooLong,
  instagramField,
  instagramUrl,
  normalizeCaption,
  parseInstagram,
  POST_CAPTION_MAX,
  POST_MAX_PHOTOS,
  POST_PHOTO_MAX_BYTES,
  POST_VIDEO_MAX_BYTES,
  postClipLength,
  postFileProblem,
  postSelectionProblem,
} from "./posts";

const MB = 1024 * 1024;

describe("store post files (#349)", () => {
  it("accepts JPEG, PNG and WebP photos of up to 15 MB", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"])
      expect(postFileProblem({ type, size: 2 * MB })).toBeNull();
    expect(postFileProblem({ type: "image/jpeg", size: POST_PHOTO_MAX_BYTES })).toBeNull();
    expect(postFileProblem({ type: "image/jpeg", size: POST_PHOTO_MAX_BYTES + 1 })).toBe(
      "photoTooBig",
    );
  });

  it("accepts only MP4 video of up to 30 MB and 15 to 60 seconds", () => {
    expect(postFileProblem({ type: "video/mp4", size: 20 * MB }, 30)).toBeNull();
    expect(postFileProblem({ type: "video/mp4", size: POST_VIDEO_MAX_BYTES }, 60)).toBeNull();
    expect(postFileProblem({ type: "video/mp4", size: POST_VIDEO_MAX_BYTES + 1 }, 30)).toBe(
      "videoTooBig",
    );
    expect(postFileProblem({ type: "video/webm", size: MB }, 30)).toBe("badType");
    expect(postFileProblem({ type: "video/quicktime", size: MB }, 30)).toBe("badType");
    expect(postFileProblem({ type: "image/gif", size: MB })).toBe("badType");
  });

  it("checks the length with the half second of slack the API allows", () => {
    expect(postFileProblem({ type: "video/mp4", size: MB }, 14.6)).toBeNull();
    expect(postFileProblem({ type: "video/mp4", size: MB }, 60.4)).toBeNull();
    expect(postFileProblem({ type: "video/mp4", size: MB }, 14.4)).toBe("videoTooShort");
    expect(postFileProblem({ type: "video/mp4", size: MB }, 60.6)).toBe("videoTooLong");
    // A browser that cannot read the length leaves the decision to the API.
    expect(postFileProblem({ type: "video/mp4", size: MB }, null)).toBeNull();
  });

  it("is 1 to 10 photos or exactly one video, never mixed", () => {
    const photo = { type: "image/jpeg" };
    const video = { type: "video/mp4" };
    expect(postSelectionProblem([])).toBe("empty");
    expect(postSelectionProblem([photo])).toBeNull();
    expect(postSelectionProblem(Array(POST_MAX_PHOTOS).fill(photo))).toBeNull();
    expect(postSelectionProblem(Array(POST_MAX_PHOTOS + 1).fill(photo))).toBe("tooManyPhotos");
    expect(postSelectionProblem([video])).toBeNull();
    expect(postSelectionProblem([video, video])).toBe("twoVideos");
    expect(postSelectionProblem([photo, video])).toBe("mixed");
  });

  it("trims the caption and limits it to 300 characters", () => {
    expect(normalizeCaption("  Yeni kolleksiya  ")).toBe("Yeni kolleksiya");
    expect(normalizeCaption("   ")).toBeNull();
    expect(captionTooLong("a".repeat(POST_CAPTION_MAX))).toBe(false);
    expect(captionTooLong(` ${"a".repeat(POST_CAPTION_MAX)} `)).toBe(false);
    expect(captionTooLong("a".repeat(POST_CAPTION_MAX + 1))).toBe(true);
  });

  it("formats a clip length", () => {
    expect(postClipLength(41_600)).toBe("0:42");
    expect(postClipLength(60_000)).toBe("1:00");
  });
});

describe("Instagram handle (#349)", () => {
  it("reads @handle and instagram.com profile links", () => {
    expect(parseInstagram("@ayzer.zerger")).toBe("ayzer.zerger");
    expect(parseInstagram("https://www.instagram.com/ayzer_zerger/")).toBe("ayzer_zerger");
    expect(parseInstagram("https://instagram.com/ayzer")).toBe("ayzer");
    expect(parseInstagram("http://m.instagram.com/ayzer?igsh=abc")).toBe("ayzer");
    expect(parseInstagram("instagram.com/ayzer")).toBe("ayzer");
    expect(parseInstagram("  @ayzer  ")).toBe("ayzer");
  });

  it("clears with an empty field", () => {
    expect(parseInstagram("")).toBe("");
    expect(parseInstagram("   ")).toBe("");
  });

  it("refuses other sites, posts and invalid handles", () => {
    for (const bad of [
      "ayzer",
      "@",
      "@a".padEnd(33, "b"),
      "@.ayzer",
      "@ayzer.",
      "@ay..zer",
      "@ay zer",
      "@ayzer!",
      "https://tiktok.com/@ayzer",
      "https://instagram.com.evil.az/ayzer",
      "https://www.instagram.com/p/C0deXyz/",
      "https://www.instagram.com/reel/abc/",
      "https://www.instagram.com/explore",
      "https://www.instagram.com/",
      "javascript:alert(1)",
    ])
      expect(parseInstagram(bad), bad).toBeNull();
  });

  it("shows a saved handle as @handle in the profile field", () => {
    expect(instagramField("ayzer")).toBe("@ayzer");
    expect(instagramField("@ayzer")).toBe("@ayzer");
    expect(instagramField("https://instagram.com/ayzer")).toBe("@ayzer");
    expect(instagramField("")).toBe("");
    expect(instagramField(null)).toBe("");
  });

  it("links to the profile", () => {
    expect(instagramUrl("ayzer.zerger")).toBe("https://www.instagram.com/ayzer.zerger/");
  });
});
