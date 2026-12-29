import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import az from "../../../../messages/az.json";
import { VideoCarousel } from "./video-carousel";

// The player is a chunk of its own; here only what the carousel tells it matters.
vi.mock("next/dynamic", () => ({
  default:
    () =>
    ({ id, playing, muted, rate, onEnded }: Record<string, unknown>) => (
      <button data-testid="player" onClick={onEnded as () => void}>
        {JSON.stringify({ id, playing, muted, rate })}
      </button>
    ),
}));

const t = az.HomeVideos;
const VIDEOS = [
  { id: "aaaaaaaaaa1", title: "Birinci", short: true },
  { id: "aaaaaaaaaa2", title: "Ikinci", short: true },
];
let reduced = false;

beforeEach(() => {
  reduced = false;
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
      observe() {
        this.cb([{ isIntersecting: true }]);
      }
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = (videos = VIDEOS) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <VideoCarousel videos={videos} />
    </NextIntlClientProvider>,
  );
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const current = () => document.querySelector("[data-video]")!;
const player = () => JSON.parse(screen.getByTestId("player").textContent!);
const mouse = { pointerType: "mouse" };

describe("YouTube videos on the home page (#563)", () => {
  it("moves to the next dot by itself, wraps around and stops on request", () => {
    show();
    wait(6_000);
    expect(current()).toHaveAttribute("data-video", VIDEOS[1].id);
    wait(6_000);
    expect(current()).toHaveAttribute("data-video", VIDEOS[0].id);
    fireEvent.click(screen.getByRole("button", { name: t.stop }));
    wait(20_000);
    expect(current()).toHaveAttribute("data-video", VIDEOS[0].id);
  });

  it("plays under a resting mouse, never moves on meanwhile, and stops when it leaves", () => {
    show();
    fireEvent.pointerEnter(current().parentElement!.parentElement!, mouse);
    expect(screen.queryByTestId("player")).toBeNull();
    wait(300);
    expect(player()).toEqual({ id: VIDEOS[0].id, playing: true, muted: true, rate: 1 });
    wait(60_000);
    expect(player().id).toBe(VIDEOS[0].id);
    fireEvent.pointerLeave(current().parentElement!.parentElement!, mouse);
    expect(player().playing).toBe(false);
  });

  it("plays with sound on a click, keeps the chosen speed and goes on after the end", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "2x" }));
    fireEvent.click(screen.getByRole("button", { name: "Videonu oynat: Birinci" }));
    expect(player()).toEqual({ id: VIDEOS[0].id, playing: true, muted: false, rate: 2 });
    fireEvent.click(screen.getByTestId("player"));
    expect(player()).toEqual({ id: VIDEOS[1].id, playing: true, muted: false, rate: 2 });
  });

  it("turns the sound on when the video under the mouse is clicked, and keeps the focus (#570)", () => {
    show();
    fireEvent.pointerEnter(current().parentElement!.parentElement!, mouse);
    wait(300);
    expect(player().muted).toBe(true);
    const button = screen.getByRole("button", { name: "Videonu oynat: Birinci" });
    button.focus();
    fireEvent.click(button);
    expect(player()).toEqual({ id: VIDEOS[0].id, playing: true, muted: false, rate: 1 });
    expect(screen.queryByRole("button", { name: "Videonu oynat: Birinci" })).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
  });

  it("stays still for a visitor who asked for reduced motion", () => {
    reduced = true;
    show();
    wait(20_000);
    expect(current()).toHaveAttribute("data-video", VIDEOS[0].id);
    fireEvent.pointerEnter(current().parentElement!.parentElement!, mouse);
    wait(1_000);
    expect(screen.queryByTestId("player")).toBeNull();
  });

  it("shows no dots or arrows for a single video", () => {
    show(VIDEOS.slice(0, 1));
    expect(screen.queryByRole("button", { name: t.next })).toBeNull();
    expect(screen.queryByRole("button", { name: t.stop })).toBeNull();
  });
});
