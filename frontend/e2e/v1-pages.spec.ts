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
 * v1 acceptance (#47): axe (WCAG 2.1 AA) and no sideways scroll at 390px and 1440px on the
 * pages added for #100, #104, #106, #112, #116, #128 and #174, with the sample data.
 */
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
}

async function check(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectNoA11yViolations(page);
}

async function signIn(page: Page, role: "merchant" | "admin") {
  const { email, password } = account(role);
  await page.goto("/en/login");
  const field = page.getByLabel("E-mail");
  await waitForHydration(field);
  await field.fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test.describe("v1 pages: axe and 390px", () => {
  for (const path of [
    "/az/products/nisan-uzukleri-gold-585-1",
    "/ru/products/toy-uzukleri-silver-925-2",
    "/az/stores",
    "/az/stores/ayzer-zerger",
    "/ru/stores/semender-zerger",
    "/az/stores?service=buy",
    "/az/repair",
    "/ru/repair",
    "/en/repair?q=nothing",
    "/az/products?kind=FASHION",
    "/az/products?hallmarkPhoto=true",
  ]) {
    test(`public ${path}`, async ({ page }) => {
      await check(page, path);
    });
  }

  // The narrowest phones (#450): long Russian words once pushed these two pages sideways.
  for (const slug of ["toy-uzukleri-silver-925-2", "nisan-uzukleri-gold-585-11"])
    for (const locale of ["az", "en", "ru"]) {
      test(`360px /${locale}/products/${slug}`, async ({ page }, info) => {
        test.skip(info.project.name.includes("desktop"), "phone width only");
        await page.setViewportSize({ width: 360, height: 740 });
        await page.goto(`/${locale}/products/${slug}`);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await expectNoSidewaysScroll(page);
      });
    }

  // Sample states (demo data, mock and API alike): bijouterie product 60 (#128), hallmark and label
  // photos of product 13 (#106).
  test("bijouterie product page and catalog section", async ({ page }) => {
    await check(page, "/az/products/qolbaqlar-polad-60");
    await expect(page.getByText(/Bu məhsul qiymətli metal deyil/)).toBeVisible();

    await check(page, "/az/products?kind=FASHION");
    const card = page.getByRole("article").filter({ hasText: "Paslanmaz polad qolbaq" });
    await expect(card).toBeVisible();
    await expect(card.getByText("Polad", { exact: true })).toBeVisible();
  });

  test("product page with hallmark and label photos, and the catalog filter", async ({ page }) => {
    await check(page, "/az/products/sirgalar-gold-585-13");
    const evidence = page.getByRole("region", { name: "Damğa və etiket" });
    await expect(evidence).toBeVisible();
    await expect(evidence.getByText(/administratoru şəkli/)).toBeVisible();
    // By attribute: the phone carousel hides the shots that are not shown (aria-hidden).
    await expect(
      page.locator('img[alt*="əyar damğasının yaxın planda şəkli"]').first(),
    ).toBeAttached();
    await expect(page.locator('img[alt*="etiketin şəkli"]').first()).toBeAttached();

    await check(page, "/az/products?hallmarkPhoto=true");
    await expect(page.getByRole("link", { name: "Səma — qızıl sırğa 585" }).first()).toBeVisible();
  });

  test("favorites whose price changed since they were added", async ({ page }) => {
    await page.goto("/az/products");
    const add = page
      .getByRole("article")
      .first()
      .getByRole("button", { name: "Seçilmişlərə əlavə et" });
    await waitForHydration(add);
    await add.click();
    // As if the favourite was added when the price was lower: the saved price goes back, and the
    // header's hourly price check is forgotten so it asks again.
    await page.evaluate(() => {
      const key = "jeparla-favorite-prices";
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, object>;
      for (const id of Object.keys(saved)) saved[id] = { ...saved[id], amount: "1.00" };
      localStorage.setItem(key, JSON.stringify(saved));
      sessionStorage.removeItem("jeparla-favorite-prices-check");
    });

    // The quiet header note (a dot, read out after the link label) on any page.
    await check(page, "/az/stores");
    await expect(page.getByText(": 1 məhsulun qiyməti dəyişib").first()).toBeAttached({
      timeout: 15_000,
    });
    await expectNoA11yViolations(page);

    await check(page, "/az/favorites");
    const changes = page.getByRole("region", { name: "Əlavə etdiyinizdən bəri qiymət dəyişib" });
    await expect(changes).toBeVisible();
    await expect(changes.getByText(/bahalaşıb/)).toBeVisible();
    await expect(changes.getByText(/^Səbəb: /).first()).toBeVisible();
  });

  test("favorites with a saved product", async ({ page }) => {
    await page.goto("/az/products");
    await page
      .getByRole("article")
      .first()
      .getByRole("button", { name: "Seçilmişlərə əlavə et" })
      .click();
    await check(page, "/az/favorites");
  });

  for (const path of [
    "/az/merchant",
    "/az/merchant/share",
    "/az/merchant/profile",
    "/az/merchant/products/new",
    "/az/merchant/products",
    "/az/merchant/pricing",
  ]) {
    test(`merchant ${path}`, async ({ page }) => {
      await signIn(page, "merchant");
      await check(page, path);
    });
  }

  for (const path of [
    "/az/admin/evidence",
    "/az/admin/stores",
    "/az/admin/notifications",
    "/az/admin/photos",
  ]) {
    test(`admin ${path}`, async ({ page }) => {
      await signIn(page, "admin");
      await check(page, path);
    });
  }

  test("admin sees the live stores with join date and plan, and the plan dialog (#397)", async ({
    page,
  }) => {
    await signIn(page, "admin");
    await page.goto("/az/admin/stores?status=APPROVED");
    // Phone cards or the desktop table: the one that is shown.
    const row = page
      .locator("li, tr")
      .filter({ hasText: "Ayzər Zərgər" })
      .filter({ visible: true });
    await expect(row.getByText(/tarixinədək/)).toBeVisible();
    const open = row.getByRole("button", { name: "Planı dəyiş: Ayzər Zərgər" });
    await waitForHydration(open);
    await open.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Son gün")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await page.getByRole("combobox", { name: "Plan", exact: true }).selectOption("PREMIUM");
    await expect(page).toHaveURL(/status=APPROVED&plan=PREMIUM/);
  });

  // Read only: AdminListsApiTests takes a product down and checks that it answers 404 afterwards.
  test("admin finds a live product by name and can take it down (#524)", async ({ page }) => {
    await signIn(page, "admin");
    await check(page, "/az/admin/products?status=APPROVED");
    const search = page.getByRole("searchbox", { name: "Məhsul və ya mağaza" });
    await waitForHydration(search);
    await search.fill("sirga sema 585");
    await expect(page).toHaveURL(/q=sirga\+sema\+585&status=APPROVED/);
    await expect(search).toHaveValue("sirga sema 585");
    const takeDown = page.getByRole("button", { name: "Saytdan götür: Səma — qızıl sırğa 585" });
    await takeDown.first().click();
    await expect(page.getByRole("dialog").getByLabel(/Səbəb/)).toBeVisible();
    await expectNoA11yViolations(page);
  });

  for (const path of ["/az/admin/users", "/az/admin/audit", "/az/admin/verification"]) {
    test(`admin list ${path}`, async ({ page }) => {
      await signIn(page, "admin");
      await check(page, path);
    });
  }

  // The sample data has no admin actions: the page shows a note there, so only the API run has rows.
  test("admin evidence queue with a photo waiting for the check", async ({ page }) => {
    test.skip(!REAL_API, "the admin queue lists photos only with the API");
    await signIn(page, "admin");
    await check(page, "/az/admin/evidence");
    await expect(page.getByText("Səma — qızıl sırğa 585").first()).toBeVisible();
  });
});
