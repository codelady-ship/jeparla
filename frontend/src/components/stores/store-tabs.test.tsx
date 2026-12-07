import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import type { StorePost } from "@/types/api";
import az from "../../../messages/az.json";
import { StorePostGrid, type StorePostLabels } from "./store-post-grid";
import { StoreTabs } from "./store-tabs";

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    prefetch: _prefetch,
    scroll: _scroll,
    ...rest
  }: Omit<ComponentProps<"a">, "href"> & {
    href: string;
    prefetch?: boolean;
    scroll?: boolean;
  }) => <a href={href} {...rest} />,
}));

const tabs = az.Stores.tabs;

function renderTabs(initial: "catalog" | "posts" = "catalog") {
  return render(
    <StoreTabs
      slug="ayzer-zerger"
      initial={initial}
      labels={{ label: tabs.label, posts: tabs.posts, catalog: tabs.catalog }}
      panels={{
        catalog: <button type="button">Qızıl üzük</button>,
        posts: <p>Paylaşımlar şəbəkəsi</p>,
      }}
    />,
  );
}

describe("StoreTabs (#349)", () => {
  it("opens on the catalog with both panels in the page", () => {
    renderTabs();
    const list = screen.getByRole("tablist", { name: tabs.label });
    const [catalog, posts] = within(list).getAllByRole("tab");
    expect(catalog).toHaveAccessibleName("Kataloqumuz");
    expect(posts).toHaveAccessibleName("Paylaşımlarımız");
    expect(catalog).toHaveAttribute("aria-selected", "true");
    expect(catalog).toHaveAttribute("href", "/stores/ayzer-zerger");
    expect(catalog).toHaveAttribute("tabindex", "0");
    expect(posts).toHaveAttribute("aria-selected", "false");
    expect(posts).toHaveAttribute("href", "/stores/ayzer-zerger?tab=posts");
    expect(posts).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tabpanel", { name: "Kataloqumuz" })).toBeVisible();
    // The closed panel is hidden, not removed: its content stays in the HTML.
    expect(screen.getByText("Paylaşımlar şəbəkəsi")).not.toBeVisible();
    expect(catalog).toHaveAttribute("aria-controls", "store-panel-catalog");
  });

  it("switches with a click and keeps the address in step", () => {
    window.history.replaceState(null, "", "/az/stores/ayzer-zerger");
    renderTabs();
    fireEvent.click(screen.getByRole("tab", { name: "Paylaşımlarımız" }));
    expect(screen.getByRole("tab", { name: "Paylaşımlarımız" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Paylaşımlar şəbəkəsi")).toBeVisible();
    expect(screen.getByRole("button", { name: "Qızıl üzük", hidden: true })).not.toBeVisible();
    expect(window.location.search).toBe("?tab=posts");
    fireEvent.click(screen.getByRole("tab", { name: "Kataloqumuz" }));
    expect(window.location.search).toBe("");
  });

  it("moves with the arrow, Home and End keys", () => {
    renderTabs("posts");
    const catalog = screen.getByRole("tab", { name: "Kataloqumuz" });
    const posts = screen.getByRole("tab", { name: "Paylaşımlarımız" });
    expect(posts).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(posts, { key: "ArrowRight" });
    expect(catalog).toHaveAttribute("aria-selected", "true");
    expect(catalog).toHaveFocus();
    fireEvent.keyDown(catalog, { key: "ArrowLeft" });
    expect(posts).toHaveFocus();
    fireEvent.keyDown(posts, { key: "Home" });
    expect(catalog).toHaveFocus();
    fireEvent.keyDown(catalog, { key: "End" });
    expect(posts).toHaveAttribute("aria-selected", "true");
  });
});

const media = (id: number, extra: Partial<StorePost["media"][number]> = {}) => ({
  id,
  url: `https://img.example/stores/1/posts/${id}.jpg`,
  contentType: "image/jpeg",
  width: 1080,
  height: 1350,
  sizeBytes: 1000,
  durationMs: null,
  posterUrl: null,
  ...extra,
});

const posts: StorePost[] = [
  {
    id: 1,
    mediaType: "VIDEO",
    caption: "Yeni üzük",
    aiGenerated: false,
    createdAt: "2026-12-06T10:00:00Z",
    media: [
      media(10, {
        url: "https://img.example/stores/1/posts/clip.mp4",
        contentType: "video/mp4",
        durationMs: 30_000,
        posterUrl: "https://img.example/stores/1/posts/poster.jpg",
      }),
    ],
  },
  {
    id: 2,
    mediaType: "PHOTO",
    caption: null,
    aiGenerated: true,
    createdAt: "2026-12-05T10:00:00Z",
    media: [media(20), media(21), media(22)],
  },
];

const labels: StorePostLabels = {
  store: "Ayzər Zərgər",
  video: "Video",
  open: { 1: "Paylaşıma bax: Yeni üzük", 2: "Paylaşıma bax (2)" },
  photos: { 2: "3 şəkil" },
  photoAlt: Array.from({ length: 10 }, (_, i) => `Ayzər Zərgər paylaşımı, şəkil ${i + 1}`),
  videoLabel: "Ayzər Zərgər videosu",
  prev: "Əvvəlki şəkil",
  next: "Növbəti şəkil",
  ai: "AI ilə yaradılıb",
  close: "Bağla",
};

describe("StorePostGrid (#349)", () => {
  it("shows one tile per post with a video or photo-count mark and the AI label", () => {
    render(<StorePostGrid posts={posts} labels={labels} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Paylaşıma bax: Yeni üzük" })).toBeInTheDocument();
    expect(screen.getByText("3 şəkil")).toBeInTheDocument();
    expect(screen.getByText("AI ilə yaradılıb")).toBeInTheDocument();
  });

  it("plays the video with its poster in the viewer", async () => {
    render(<StorePostGrid posts={posts} labels={labels} />);
    fireEvent.click(screen.getByRole("button", { name: "Paylaşıma bax: Yeni üzük" }));
    const video = await screen.findByLabelText("Ayzər Zərgər videosu");
    expect(video.tagName).toBe("VIDEO");
    expect(video).toHaveAttribute("poster", "https://img.example/stores/1/posts/poster.jpg");
    expect(video).toHaveAttribute("preload", "metadata");
    expect(video).toHaveAttribute("playsinline");
    expect(screen.getByText("Yeni üzük")).toBeInTheDocument();
  });

  it("turns the photos with the buttons and the arrow keys", async () => {
    render(<StorePostGrid posts={posts} labels={labels} />);
    fireEvent.click(screen.getByRole("button", { name: "Paylaşıma bax (2)" }));
    expect(await screen.findByAltText("Ayzər Zərgər paylaşımı, şəkil 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Əvvəlki şəkil" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Növbəti şəkil" }));
    expect(screen.getByAltText("Ayzər Zərgər paylaşımı, şəkil 2")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
    expect(screen.getByAltText("Ayzər Zərgər paylaşımı, şəkil 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Növbəti şəkil" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowLeft" });
    expect(screen.getByAltText("Ayzər Zərgər paylaşımı, şəkil 2")).toBeInTheDocument();
  });
});
