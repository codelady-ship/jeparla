import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetalSwitch } from "./metal-switch";

const push = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, prefetch: _p, ...rest }: Record<string, unknown>) => (
    <a href={href as string} {...rest}>
      {children as React.ReactNode}
    </a>
  ),
  useRouter: () => ({ push }),
}));

const names = { GOLD: "Qızıl", SILVER: "Gümüş", PLATINUM: "Platin", PALLADIUM: "Palladium" };

function renderSwitch() {
  render(
    <MetalSwitch
      metal="SILVER"
      sibling={{ slug: "ring-gold-585-7", metal: "GOLD" }}
      label="Bu dizayn başqa metalda"
      names={names}
    />,
  );
  return screen.getByRole("navigation", { name: "Bu dizayn başqa metalda" }).querySelector("ul")!;
}

describe("MetalSwitch", () => {
  beforeEach(() => push.mockClear());

  it("marks the current metal and links the other, gold first", () => {
    const list = renderSwitch();
    const items = list.querySelectorAll("li");
    expect(items[0].textContent).toBe("Qızıl");
    expect(items[1].textContent).toBe("Gümüş");
    expect(screen.getByRole("link", { name: "Qızıl" })).toHaveAttribute(
      "href",
      "/products/ring-gold-585-7",
    );
    expect(screen.getByText("Gümüş")).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Gümüş" })).toBeNull();
  });

  it("keeps each hit area on its own pill", () => {
    // touch-target draws an absolute ::after; only a positioned pill keeps it from covering the page.
    const list = renderSwitch();
    const pills = list.querySelectorAll(".touch-target");
    expect(pills).toHaveLength(2);
    for (const pill of pills) expect(pill).toHaveClass("relative");
  });

  it("opens the other metal on a touch swipe towards it", () => {
    const list = renderSwitch();
    // Gold is on the left: a swipe to the right does nothing, a swipe to the left opens it.
    fireEvent.pointerDown(list, { pointerType: "touch", clientX: 100 });
    fireEvent.pointerUp(list, { pointerType: "touch", clientX: 180 });
    expect(push).not.toHaveBeenCalled();
    fireEvent.pointerDown(list, { pointerType: "touch", clientX: 180 });
    fireEvent.pointerUp(list, { pointerType: "touch", clientX: 100 });
    expect(push).toHaveBeenCalledWith("/products/ring-gold-585-7");
  });

  it("ignores a short touch and the mouse", () => {
    const list = renderSwitch();
    fireEvent.pointerDown(list, { pointerType: "touch", clientX: 100 });
    fireEvent.pointerUp(list, { pointerType: "touch", clientX: 80 });
    fireEvent.pointerDown(list, { pointerType: "mouse", clientX: 180 });
    fireEvent.pointerUp(list, { pointerType: "mouse", clientX: 100 });
    expect(push).not.toHaveBeenCalled();
  });
});
