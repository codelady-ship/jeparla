import { describe, expect, it } from "vitest";
import { pickStoreTab, postsPage, storeTabHref, STORE_TABS } from "./tabs";

describe("store page sections (#349)", () => {
  it("opens on the catalog, the default and first section", () => {
    expect(STORE_TABS[0]).toBe("catalog");
    expect(pickStoreTab({})).toBe("catalog");
    expect(pickStoreTab({ q: "üzük" })).toBe("catalog");
    expect(pickStoreTab({ tab: "catalog" })).toBe("catalog");
  });

  it("opens the posts only when asked for", () => {
    expect(pickStoreTab({ tab: "posts" })).toBe("posts");
    expect(pickStoreTab({ tab: ["posts", "catalog"] })).toBe("posts");
    expect(pickStoreTab({ tab: ["catalog", "posts"] })).toBe("catalog");
  });

  it("ignores an unknown tab", () => {
    expect(pickStoreTab({ tab: "reviews" })).toBe("catalog");
  });

  it("reads the posts page", () => {
    expect(postsPage({})).toBe(0);
    expect(postsPage({ postsPage: "3" })).toBe(3);
    expect(postsPage({ postsPage: "-1" })).toBe(0);
    expect(postsPage({ postsPage: "abc" })).toBe(0);
    expect(postsPage({ postsPage: "1.5" })).toBe(0);
  });

  it("links to a section; the catalog is the canonical store URL", () => {
    expect(storeTabHref("ayzer-zerger", "catalog")).toBe("/stores/ayzer-zerger");
    expect(storeTabHref("ayzer-zerger", "posts", 2)).toBe(
      "/stores/ayzer-zerger?tab=posts&postsPage=2",
    );
    expect(storeTabHref("ayzer-zerger", "posts", 0)).toBe("/stores/ayzer-zerger?tab=posts");
  });
});
