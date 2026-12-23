import { expect, test } from "./fixtures";

/**
 * Home page scroll motion and the checks section (#287): the three checks sit side by
 * side on wide screens; content that comes in on scroll is shown once it is reached,
 * and nothing is hidden without JavaScript.
 */
test("the three checks sit in one row on wide screens", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "a wide-screen layout");
  await page.goto("/az");
  const checks = page.locator("[data-checks] > li");
  await expect(checks).toHaveCount(3);
  await checks.first().scrollIntoViewIfNeeded();
  const tops = await checks.evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size, `check tops ${tops.join(", ")}`).toBe(1);
});

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("sections below the hero come in when scrolled to", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one viewport is enough");
    await page.goto("/az");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "");
    const checks = page.locator("[data-checks]");
    await expect(checks).toHaveAttribute("data-reveal", "hidden");
    // Sections above take their real height as they render (content-visibility), so the
    // first scroll can land short: scroll again until the list has been reached.
    await expect(async () => {
      await checks.scrollIntoViewIfNeeded();
      await expect(checks).toHaveAttribute("data-reveal", "shown", { timeout: 1000 });
    }).toPass();
    await expect
      .poll(() =>
        checks
          .locator("li")
          .last()
          .evaluate((el) => Number(getComputedStyle(el).opacity)),
      )
      .toBe(1);
  });
});

test.describe("scroll parallax", () => {
  test.use({ reducedMotion: "no-preference" });

  for (const path of ["/az", "/az/products", "/az/sell"]) {
    test(`what arrives on ${path} comes from its own depth and lands`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-motion", "");
      /** How far below its place each arriving element on the screen is drawn, and where that place is. */
      const arriving = () =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>("[data-reveal], [data-reveal-item]")]
            .filter((el) => getComputedStyle(el).animationName === "parallax-arrive")
            .map((el) => {
              const y = Number.parseFloat(getComputedStyle(el).translate.split(" ")[1] ?? "0") || 0;
              return { y, top: el.getBoundingClientRect().top - y };
            })
            .filter(({ top }) => top < innerHeight),
        );
      let deepest = 0;
      let bottom = false;
      for (let step = 0; step < 80 && !bottom; step++) {
        bottom = await page.evaluate(() => {
          scrollBy({ top: 200, behavior: "instant" });
          return scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
        });
        for (const { y } of await arriving()) deepest = Math.max(deepest, y);
      }
      expect(bottom).toBe(true);
      expect(deepest).toBeGreaterThan(20);
      // At the end of the page everything has landed, also what stands right above the footer.
      await expect
        .poll(async () => Math.max(0, ...(await arriving()).map(({ y }) => y)))
        .toBeLessThan(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
    });
  }

  test("a home section stays while the next one slides over it", async ({ page }) => {
    await page.goto("/az");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "");
    const read = () =>
      page.evaluate(() => {
        const sheet = document.querySelector(".home-below > :not(.sticky-film, :last-child)")!;
        const next = sheet.nextElementSibling!;
        return {
          gap: innerHeight - sheet.getBoundingClientRect().bottom,
          next: next.getBoundingClientRect().top / innerHeight,
          above: next.contains(document.elementFromPoint(innerWidth / 2, innerHeight - 5)),
        };
      });
    // Sections take their real height as they render, so aim again until the next one is half way up.
    await expect(async () => {
      await page.evaluate(() => {
        const sheet = document.querySelector(".home-below > :not(.sticky-film, :last-child)")!;
        const top = sheet.nextElementSibling!.getBoundingClientRect().top;
        scrollBy({ top: top - innerHeight / 2, behavior: "instant" });
      });
      const { gap, next, above } = await read();
      expect(Math.abs(next - 0.5)).toBeLessThan(0.05);
      expect(Math.abs(gap)).toBeLessThan(3);
      expect(above).toBe(true);
    }).toPass({ timeout: 10_000 });
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, reducedMotion: "no-preference" });

  test("everything below the hero is visible", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one viewport is enough");
    await page.goto("/az");
    const hidden = await page.evaluate(
      () =>
        [...document.querySelectorAll("[data-reveal], [data-reveal-item]")].filter(
          (el) => getComputedStyle(el).opacity !== "1",
        ).length,
    );
    expect(hidden).toBe(0);
  });
});
