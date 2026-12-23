import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Motion rules live in CSS; these checks keep them composite-only and switchable (#118).
const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

/** Body of the first block that starts with `head` (balanced braces). */
function block(head: string): string {
  const start = css.indexOf(head);
  if (start < 0) throw new Error(`missing: ${head}`);
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error(`unbalanced: ${head}`);
}

describe("micro-animations", () => {
  it("switches every new animation off for reduced motion", () => {
    const reduced = block("@media (prefers-reduced-motion: reduce)");
    for (const cls of [".img-swap", ".press-icon", ".value-in", ".value-out", ".blink-alert"]) {
      expect(reduced).toContain(cls);
    }
    expect(reduced).toMatch(/\.blink-alert::after,\s*\.value-in \{\s*animation: none/);
  });

  it("animates only opacity and transform", () => {
    for (const head of [
      "@keyframes value-out",
      "@keyframes value-in",
      "@keyframes blink-alert",
      "@utility img-swap",
      "@utility press-icon",
    ]) {
      const props = [...block(head).matchAll(/^\s*([a-z-]+)\s*:/gm)].map((m) => m[1]);
      const animated = props.filter((p) => !["transition", "animation", "display"].includes(p));
      expect(
        animated.every((p) => p === "opacity" || p === "transform"),
        head,
      ).toBe(true);
    }
  });

  it("takes durations from the motion tokens", () => {
    for (const head of ["@utility img-swap", "@utility press-icon", "@utility value-in"]) {
      expect(block(head)).toMatch(/var\(--duration-[a-z]+\)/);
      expect(block(head)).not.toMatch(/\d+m?s\b/);
    }
  });
});

describe("scroll parallax", () => {
  const rules = css.slice(css.indexOf("@keyframes parallax-lag"));

  it("moves only by translate, so layout never shifts", () => {
    for (const head of ["@keyframes parallax-arrive", "@keyframes parallax-lag"]) {
      const props = [...block(head).matchAll(/^\s*([a-z-]+)\s*:/gm)].map((m) => m[1]);
      expect(new Set(props), head).toEqual(new Set(["translate"]));
    }
  });

  it("runs only with motion allowed and scroll-driven animations", () => {
    expect(rules).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{\s*@supports \(animation-timeline: view\(\)\) \{\s*:root\[data-motion\]/,
    );
    expect(css.match(/animation: parallax-/g)).toHaveLength(2);
  });
});

describe("home sections as sheets", () => {
  it("holds a section still by translate only, where motion is allowed", () => {
    const props = [...block("@keyframes sheet-stay").matchAll(/^\s*([a-z-]+)\s*:/gm)];
    expect(props.map((m) => m[1])).toEqual(["translate"]);
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{\s*@supports \(animation-timeline: view\(\)\) \{\s*:root\[data-motion\] \.home-below > :not\(\.sticky-film, :last-child\)/,
    );
  });
});
