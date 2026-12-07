import type { Page } from "@playwright/test";
import {
  account,
  expect,
  expectNoA11yViolations,
  REAL_API,
  test,
  waitForHydration,
} from "./fixtures";

/**
 * Store posts (#349): the "Kataloqumuz" / "Paylaşımlarımız" tabs of a store page and the
 * seller's posts screen with the video guideline. The sample data has no posts (a made-up
 * post would be a fake store voice), so the public side checks the tabs, the empty state and
 * that the catalog is the default and stays in the HTML; publishing itself is covered by the
 * backend tests.
 */
const STORE = "/az/stores/ayzer-zerger";

test.describe("store page sections", () => {
  test("the canonical store URL opens on the catalog, the posts are one tab away", async ({
    page,
  }) => {
    await page.goto(STORE);
    const sections = page.getByRole("tablist", { name: "Mağaza bölmələri" });
    const posts = sections.getByRole("tab", { name: "Paylaşımlarımız" });
    const catalog = sections.getByRole("tab", { name: "Kataloqumuz" });
    await expect(catalog).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Mağazada axtar")).toBeVisible();
    await expectNoA11yViolations(page);

    await waitForHydration(posts);
    await posts.click();
    await expect(page).toHaveURL(/\?tab=posts$/);
    await expect(posts).toHaveAttribute("aria-selected", "true");
    if (!REAL_API) {
      await expect(page.getByRole("heading", { name: "Hələ paylaşım yoxdur" })).toBeVisible();
    }
    // The catalog is hidden, not removed.
    await expect(page.locator("#store-panel-catalog a[href*='/products/']").first()).toBeAttached();
    await expectNoA11yViolations(page);

    await page.keyboard.press("ArrowLeft");
    await expect(catalog).toBeFocused();
    await expect(catalog).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/ayzer-zerger$/);
    await expect(page.getByLabel("Mağazada axtar")).toBeVisible();
  });

  test("?tab=posts is server-rendered on the posts, with the catalog still in the HTML", async ({
    page,
  }) => {
    await page.goto(`${STORE}?tab=posts`);
    await expect(
      page
        .getByRole("tablist", { name: "Mağaza bölmələri" })
        .getByRole("tab", { name: "Paylaşımlarımız" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#store-panel-catalog a[href*='/products/']").first()).toBeAttached();
  });

  test("the sections are translated", async ({ page }) => {
    await page.goto("/en/stores/ayzer-zerger");
    const sections = page.getByRole("tablist", { name: "Store sections" });
    await expect(sections.getByRole("tab", { name: "Our posts" })).toBeVisible();
    await expect(sections.getByRole("tab", { name: "Our catalog" })).toBeVisible();
    await page.goto("/ru/stores/ayzer-zerger");
    await expect(page.getByRole("tab", { name: "Наши публикации" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Наш каталог" })).toBeVisible();
  });
});

test.describe("seller posts screen", () => {
  async function signIn(page: Page) {
    const { email, password } = account("merchant");
    await page.goto("/en/login");
    const field = page.getByLabel("E-mail");
    await waitForHydration(field);
    await field.fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);
  }

  test("shows the video guideline and refuses a wrong file before uploading", async ({ page }) => {
    await signIn(page);
    await page.goto("/az/merchant/posts");
    await expect(page.getByRole("heading", { level: 1, name: "Paylaşımlar" })).toBeVisible();
    const guide = page.getByRole("region", { name: "Peşəkar video qaydaları" });
    await expect(guide).toContainText("Şaquli 9:16");
    await expect(guide).toContainText("1080x1920");
    await expect(guide).toContainText("15-60 saniyə");
    await expect(guide).toContainText("MP4 (H.264), ən çox 30 MB");
    await expectNoA11yViolations(page);

    const input = page.getByLabel("Şəkil və ya video seçin");
    await waitForHydration(input);
    const uploads: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/merchant/posts")) uploads.push(req.url());
    });
    await input.setInputFiles({
      name: "clip.mov",
      mimeType: "video/quicktime",
      buffer: Buffer.from("not a video"),
    });
    await expect(
      page.getByRole("form", { name: "Yeni paylaşım" }).getByRole("alert"),
    ).toContainText("clip.mov");
    expect(uploads).toEqual([]);
  });
});
