import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StorePost } from "@/types/api";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { PostComposer } from "./post-composer";

const t = az.Merchant.posts;
const MB = 1024 * 1024;

const renderIn = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      {ui}
    </NextIntlClientProvider>,
  );

const file = (name: string, type: string, size = 1000) => {
  const f = new File(["x"], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};

const pick = (...files: File[]) =>
  fireEvent.change(screen.getByLabelText(t.pick), { target: { files } });

const fetchMock = vi.fn();
const puts: { url: string; headers: Record<string, string> }[] = [];

/** Storage PUT: reports progress, then 200. */
class FakeXhr {
  status = 0;
  url = "";
  headers: Record<string, string> = {};
  timeout = 0;
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  open(_method: string, url: string) {
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send() {
    puts.push({ url: this.url, headers: this.headers });
    queueMicrotask(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 } as ProgressEvent);
      this.status = 200;
      this.onload?.();
    });
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const published: StorePost = {
  id: 5,
  mediaType: "PHOTO",
  caption: "Yeni kolleksiya",
  aiGenerated: false,
  createdAt: "2026-12-06T10:00:00Z",
  media: [],
};

beforeEach(() => {
  fetchMock.mockReset();
  puts.length = 0;
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PostComposer (#349)", () => {
  it("shows the limits next to the file field", () => {
    renderIn(<PostComposer onPublished={() => {}} />);
    expect(screen.getByLabelText(t.pick)).toHaveAttribute("multiple");
    expect(screen.getByText(/1-10 şəkil/)).toBeInTheDocument();
    expect(screen.getByText(/MP4, 15-60 saniyə, ən çox 30 MB/)).toBeInTheDocument();
  });

  it("refuses a format the API does not accept before anything is sent", async () => {
    renderIn(<PostComposer onPublished={() => {}} />);
    pick(file("clip.mov", "video/quicktime"));
    expect(await screen.findByRole("alert")).toHaveTextContent("clip.mov");
    expect(screen.getByRole("alert")).toHaveTextContent("MP4 (H.264)");
    pick(file("clip.webm", "video/webm"));
    expect(await screen.findByRole("alert")).toHaveTextContent("clip.webm");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a video that is too big, too short or too long", async () => {
    const lengths = [30, 10, 75];
    renderIn(
      <PostComposer onPublished={() => {}} durationOf={async () => lengths.shift() ?? null} />,
    );
    pick(file("big.mp4", "video/mp4", 31 * MB));
    expect(await screen.findByRole("alert")).toHaveTextContent("30 MB");
    pick(file("short.mp4", "video/mp4", MB));
    expect(await screen.findByRole("alert")).toHaveTextContent("ən azı 15 saniyə");
    pick(file("long.mp4", "video/mp4", MB));
    expect(await screen.findByRole("alert")).toHaveTextContent("ən çox 60 saniyə");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a photo over 15 MB", async () => {
    renderIn(<PostComposer onPublished={() => {}} />);
    pick(file("ring.jpg", "image/jpeg", 16 * MB));
    expect(await screen.findByRole("alert")).toHaveTextContent("15 MB");
  });

  it("keeps photos and a video apart and stops at 10 photos", async () => {
    renderIn(<PostComposer onPublished={() => {}} durationOf={async () => 30} />);
    pick(file("ring.jpg", "image/jpeg"));
    expect(await screen.findByAltText("Şəkil 1")).toBeInTheDocument();
    pick(file("clip.mp4", "video/mp4", MB));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.mixed);
    pick(...Array.from({ length: 10 }, (_, i) => file(`p${i}.jpg`, "image/jpeg")));
    expect(await screen.findByRole("alert")).toHaveTextContent("ən çox 10 şəkil");
  });

  it("asks for a file before publishing and limits the caption", async () => {
    renderIn(<PostComposer onPublished={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: t.publish }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.empty);
    pick(file("ring.jpg", "image/jpeg"));
    await screen.findByAltText("Şəkil 1");
    fireEvent.change(screen.getByLabelText(t.caption), { target: { value: "a".repeat(301) } });
    expect(screen.getByText("301/300")).toBeInTheDocument();
    expect(screen.getByLabelText(t.caption)).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(screen.getByRole("button", { name: t.publish }));
    expect(await screen.findByRole("alert")).toHaveTextContent("300 simvol");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uploads each photo straight to storage, then publishes the keys in order", async () => {
    let n = 0;
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url === "/api/merchant/posts/uploads") {
        n += 1;
        return json({
          key: `stores/1/posts/k${n}.jpg`,
          url: `https://storage.example/k${n}`,
          method: "PUT",
          headers: { "Content-Type": "image/jpeg" },
          expiresAt: "2026-12-06T10:10:00Z",
          maxBytes: 15 * MB,
        });
      }
      if (url === "/api/merchant/posts") {
        expect(JSON.parse(String(init.body))).toEqual({
          keys: ["stores/1/posts/k1.jpg", "stores/1/posts/k2.jpg"],
          posterKey: null,
          caption: "Yeni kolleksiya",
          aiGenerated: true,
        });
        return json(published);
      }
      throw new Error(url);
    });
    const onPublished = vi.fn();
    renderIn(<PostComposer onPublished={onPublished} />);
    pick(file("a.jpg", "image/jpeg"), file("b.png", "image/png"));
    await screen.findByAltText("Şəkil 2");
    fireEvent.change(screen.getByLabelText(t.caption), {
      target: { value: "  Yeni kolleksiya  " },
    });
    fireEvent.click(screen.getByLabelText(t.aiLabel));
    fireEvent.click(screen.getByRole("button", { name: t.publish }));
    await waitFor(() => expect(onPublished).toHaveBeenCalledWith(published));
    expect(puts.map((p) => p.url)).toEqual([
      "https://storage.example/k1",
      "https://storage.example/k2",
    ]);
    expect(puts[0].headers["Content-Type"]).toBe("image/jpeg");
    expect(screen.getByRole("status")).toHaveTextContent(t.published);
    expect(screen.queryByAltText("Şəkil 1")).not.toBeInTheDocument();
  });

  it("shows the backend's own sentence when it refuses the post", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/merchant/posts/uploads"
        ? json({ errors: { form: "Mağazada ən çox 60 paylaşım ola bilər." } }, 409)
        : json({}),
    );
    renderIn(<PostComposer onPublished={() => {}} />);
    pick(file("a.jpg", "image/jpeg"));
    await screen.findByAltText("Şəkil 1");
    fireEvent.click(screen.getByRole("button", { name: t.publish }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Mağazada ən çox 60 paylaşım ola bilər.",
    );
  });

  it("has every text in az, en and ru", () => {
    const keys = (o: object, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === "object" ? keys(v as object, `${p}${k}.`) : [`${p}${k}`],
      );
    const azKeys = keys(az.Merchant.posts).sort();
    expect(keys(en.Merchant.posts).sort()).toEqual(azKeys);
    expect(keys(ru.Merchant.posts).sort()).toEqual(azKeys);
    expect(keys(en.Stores.posts).sort()).toEqual(keys(az.Stores.posts).sort());
    expect(keys(ru.Stores.tabs).sort()).toEqual(keys(az.Stores.tabs).sort());
    expect(az.Stores.tabs.posts).toBe("Paylaşımlarımız");
    expect(az.Stores.tabs.catalog).toBe("Kataloqumuz");
  });
});
