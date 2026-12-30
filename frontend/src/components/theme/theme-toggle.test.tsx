import { fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "./theme-toggle";

const setTheme = vi.fn();
let resolvedTheme = "light";
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme, setTheme }) }));

const labels = { toDark: "Gecə rejimi", toLight: "Gündüz rejimi" };

describe("ThemeToggle", () => {
  it("switches light to dark", () => {
    resolvedTheme = "light";
    render(<ThemeToggle labels={labels} />);
    fireEvent.click(screen.getByRole("button", { name: labels.toDark }));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });

  it("switches dark to light", () => {
    resolvedTheme = "dark";
    render(<ThemeToggle labels={labels} />);
    fireEvent.click(screen.getByRole("button", { name: labels.toLight }));
    expect(setTheme).toHaveBeenCalledWith("light");
  });

  it("gets the right name after the server's HTML, which does not know the theme", async () => {
    resolvedTheme = "dark";
    const errors = vi.fn();
    const box = document.createElement("div");
    document.body.append(box);
    box.innerHTML = renderToString(<ThemeToggle labels={labels} />);
    expect(box.querySelector("button")).toHaveAccessibleName(labels.toDark);
    const root = await act(async () =>
      hydrateRoot(box, <ThemeToggle labels={labels} />, { onRecoverableError: errors }),
    );
    expect(box.querySelector("button")).toHaveAccessibleName(labels.toLight);
    expect(errors).not.toHaveBeenCalled();
    act(() => root.unmount());
    box.remove();
  });
});
