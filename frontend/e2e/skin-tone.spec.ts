import type { Locator, Page } from "@playwright/test";
import {
  expect,
  expectNoA11yViolations,
  isPhone,
  REAL_API,
  test,
  waitForHydration,
} from "./fixtures";

/**
 * Skin tone of the AI model (#672). One sample product has an AI model photo with a skin mask; on a phone it is the
 * second frame of the carousel.
 */
const PRODUCT = "/az/products/zencirler-silver-925-14";
const NAME = "Modelin dəri tonu";

test.skip(REAL_API, "the demo seed has no model photo with a skin mask");

/** Share of the painted pixels in a box of the canvas (parts of its width and height). */
const painted = (canvas: Locator, box: [number, number, number, number]) =>
  canvas.evaluate((el, [x, y, w, h]) => {
    const c = el as HTMLCanvasElement;
    const data = c
      .getContext("2d")!
      .getImageData(c.width * x, c.height * y, c.width * w, c.height * h).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
    return n / (data.length / 4);
  }, box);

async function open(page: Page) {
  await page.goto(PRODUCT);
  if (isPhone(page)) {
    const toModel = page.getByRole("button", { name: "Modeldə bax" }).filter({ visible: true });
    await waitForHydration(toModel);
    await toModel.click();
  }
  const slider = page.getByRole("slider", { name: NAME });
  await expect(slider.locator("visible=true")).toHaveCount(1);
  return slider.locator("visible=true");
}

test("the slider at the right of the model photo changes the skin only", async ({ page }) => {
  const slider = await open(page);
  await slider.scrollIntoViewIfNeeded();
  await expect(slider).toHaveAttribute("aria-valuetext", "Şəkildəki ton");

  // At the right side, over the photo, clear of its other buttons.
  const control = page.locator("[data-skin-tone]").filter({ visible: true });
  const box = (await control.boundingBox())!;
  const photo = page.locator("img[src*='model-0']").filter({ visible: true }).first();
  const frame = (await photo.boundingBox())!;
  expect(box.x).toBeGreaterThan(frame.x + frame.width / 2);
  expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
  expect(box.y).toBeGreaterThanOrEqual(frame.y);
  expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
  if (isPhone(page)) {
    for (const name of ["Orijinal şəklə bax", /böyüt/i]) {
      const other = await page
        .getByRole("button", { name })
        .filter({ visible: true })
        .boundingBox();
      expect(other!.y + other!.height <= box.y || other!.y >= box.y + box.height).toBe(true);
    }
  }

  // A drag down: darker, still on the same photo, and the full view stays closed.
  // The knob starts in the middle.
  const thumb = (await slider.boundingBox())!;
  const x = thumb.x + thumb.width / 2;
  await page.mouse.move(x, thumb.y + thumb.height / 2);
  await page.mouse.down();
  await page.mouse.move(x - 60, thumb.y + 60, { steps: 6 });
  await page.mouse.move(x - 60, box.y + box.height + 80, { steps: 6 });
  await page.mouse.up();
  await expect(slider).toHaveAttribute("aria-valuetext", "100% tünd");
  await expect(slider).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const canvas = page.locator("canvas[data-skin=darker]").filter({ visible: true });
  await expect(canvas).toHaveAttribute("data-painted", "true");
  await expect(canvas).toHaveCSS("opacity", "1");
  expect(await painted(canvas, [0, 0, 1, 1])).toBeGreaterThan(0.03);
  // The background at the top corners is as in the photo.
  expect(await painted(canvas, [0, 0, 0.08, 0.08])).toBe(0);
  expect(await painted(canvas, [0.92, 0, 0.08, 0.08])).toBe(0);
  await expectNoA11yViolations(page);

  await control.getByRole("button", { name: "Orijinal dəri tonuna qayıt" }).click();
  await expect(slider).toHaveAttribute("aria-valuetext", "Şəkildəki ton");
  await expect(canvas).toHaveCSS("opacity", "0");
});

test("the keyboard moves the slider and the full view keeps the tone", async ({ page }) => {
  const slider = await open(page);
  await slider.focus();
  await page.keyboard.press("ArrowUp");
  await expect(slider).toHaveAttribute("aria-valuetext", "5% açıq");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(slider).toHaveAttribute("aria-valuetext", "5% tünd");
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", "100% açıq");

  await page
    .getByRole("button", { name: isPhone(page) ? /böyüt/i : /böyüt.*Şəkil 2/i })
    .filter({ visible: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("slider", { name: NAME })).toHaveAttribute(
    "aria-valuetext",
    "100% açıq",
  );
  await expect(dialog.locator("canvas[data-skin=lighter]")).toHaveAttribute("data-painted", "true");
});
