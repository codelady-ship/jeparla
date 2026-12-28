import type { Page } from "@playwright/test";
import az from "../messages/az.json";
import { allowRefusedFiles, expect, test, waitForHydration } from "./fixtures";

/**
 * A dialog whose code does not arrive (weak connection, a new deploy) must not take the product page with it (#429).
 * Every script asked for after the page is ready is refused, then allowed again.
 */
const PRODUCT = "/az/products/nisan-uzukleri-gold-585-1";

// Files that the service worker asks for do not pass page.route.
test.use({ serviceWorkers: "block" });

for (const [name, button] of [
  ["photo", /^Şəkli böyüt/],
  ["report", /Şikayət/],
] as const) {
  test(`the product page survives a missing ${name} dialog`, async ({ page }) => {
    allowRefusedFiles();
    await page.goto(PRODUCT, { waitUntil: "networkidle" });
    const opener = page.getByRole("button", { name: button }).filter({ visible: true }).first();
    await waitForHydration(opener);

    let refused = 0;
    await page.route(/\.js(\?|$)/, (route) => {
      refused++;
      return route.abort();
    });
    await opener.click();
    // The first load and its own second try.
    await page.waitForTimeout(1500);
    expect(refused).toBeGreaterThan(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ }).first()).toBeAttached();

    await page.unroute(/\.js(\?|$)/);
    // A second try still on its way opens the dialog by itself and hides the button; otherwise the next press does.
    const dialog = page.getByRole("dialog");
    await expect(async () => {
      if (!(await dialog.isVisible())) await opener.click({ timeout: 2000 });
      await expect(dialog).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 20_000 });
  });
}

/** Refuses every script asked for from now on; returns how many were. */
async function refuseScripts(page: Page) {
  let refused = 0;
  await page.route(/\.js(\?|$)/, (route) => {
    refused++;
    return route.abort();
  });
  return () => refused;
}

test("the search window survives a missing photo search (#555)", async ({ page }) => {
  allowRefusedFiles();
  await page.goto("/az", { waitUntil: "networkidle" });
  const opener = page
    .getByRole("button", { name: /^Axtarış/ })
    .filter({ visible: true })
    .first();
  await waitForHydration(opener);
  await opener.click();
  const dialog = page.getByRole("dialog");
  const camera = dialog.getByRole("button", { name: az.Search.photo.open });
  await expect(camera).toBeVisible();
  const refused = await refuseScripts(page);
  await camera.click();
  await page.waitForTimeout(1500);
  expect(refused()).toBeGreaterThan(0);
  await expect(camera).toHaveAttribute("aria-pressed", "false");
  await expect(dialog.getByRole("combobox")).toBeVisible();
});
