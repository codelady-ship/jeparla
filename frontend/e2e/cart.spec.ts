import type { Page } from "@playwright/test";
import {
  account,
  expect,
  expectNoA11yViolations,
  REAL_API,
  test,
  testPassword,
  waitForHydration,
} from "./fixtures";

/** Cart, price targets and interest panels (#359), with the sample data. */
const PRODUCT = "/az/products/nisan-uzukleri-gold-585-1";
const SHOTS = process.env.E2E_SHOTS;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.screenshot({
    path: `${SHOTS}/${name}-${test.info().project.name}.png`,
    fullPage: true,
  });
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/en/login");
  const field = page.getByLabel("E-mail");
  await waitForHydration(field);
  await field.fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test.describe("cart", () => {
  test("adds a product, groups it by store and prepares the WhatsApp message", async ({ page }) => {
    await page.goto(PRODUCT);
    const name = (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
    const add = page.getByRole("button", { name: "Səbətə əlavə et" });
    await waitForHydration(add);
    await add.click();
    await expect(page.getByRole("button", { name: "Səbətdən çıxar" })).toBeVisible();
    // The header shows the cart with its count on every screen, phones included (#366).
    const headerCart = page
      .getByRole("banner")
      .getByRole("link", { name: /^Səbətim\s*\(\s*1\s*\)$/ });
    await expect(headerCart).toBeVisible();
    await expect(headerCart).toHaveAttribute("href", "/az/cart");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await shot(page, "product-controls");

    await page.goto("/az/cart");
    await expect(page.getByRole("heading", { level: 1, name: "Səbətim" })).toBeVisible();
    await expect(page.getByText("Səbət yalnız siyahıdır")).toBeVisible();
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name, exact: true })).toBeVisible();
    const send = main.getByRole("link", { name: /siyahını WhatsApp-da göndər/ });
    await expect(send).toHaveAttribute("href", /^https:\/\/wa\.me\/\d+\?text=/);
    const text = new URL((await send.getAttribute("href"))!).searchParams.get("text")!;
    expect(text).toContain(name);
    expect(text).toContain("/az/products/nisan-uzukleri-gold-585-1");
    await expectNoA11yViolations(page);
    await shot(page, "cart");

    // Survives a reload (kept in the browser), then goes away.
    await page.reload();
    await main.getByRole("button", { name: `${name} səbətdən çıxar` }).click();
    await expect(page.getByRole("heading", { name: "Səbət boşdur" })).toBeVisible();
  });
});

test.describe("price targets", () => {
  test("the opening hours line does not move the button (#436)", async ({ browser }) => {
    /** Height from the top of the page to the button; `now` null: the server HTML alone. */
    async function top(now: string | null) {
      const { viewport, hasTouch, baseURL } = test.info().project.use;
      const context = await browser.newContext({
        viewport,
        hasTouch,
        baseURL,
        reducedMotion: "reduce",
        javaScriptEnabled: now !== null,
      });
      const page = await context.newPage();
      if (now) await page.clock.setFixedTime(new Date(now));
      await page.goto(PRODUCT);
      if (now) await expect(page.getByText(/^(Mağaza indi|İndi) /).first()).toBeVisible();
      const button = page.getByRole("button", { name: "Qiymət düşəndə xəbər ver" });
      const y = await button.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
      await context.close();
      return Math.round(y);
    }
    const server = await top(null);
    expect(await top("2026-12-19T18:00:00Z"), "closed until Monday").toBe(server);
    expect(await top("2026-12-18T08:00:00Z"), "open").toBe(server);
  });

  test("asks a guest to sign in", async ({ page }) => {
    await page.goto(PRODUCT);
    const open = page.getByRole("button", { name: "Qiymət düşəndə xəbər ver" });
    await waitForHydration(open);
    await open.click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Qiymət hədəfi üçün daxil olun" }),
    ).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Daxil ol" })).toHaveAttribute(
      "href",
      /\/login\?next=/,
    );
  });

  test("a buyer sets a target and manages it on the account page", async ({ page }) => {
    test.skip(REAL_API, "the seeded API accounts have no buyer");
    await signIn(page, "buyer@example.com", testPassword());
    await page.goto(PRODUCT);
    const open = page.getByRole("button", { name: "Qiymət düşəndə xəbər ver" });
    await waitForHydration(open);
    await open.click();
    const dialog = page.getByRole("dialog");
    const amount = dialog.getByLabel("İstədiyiniz qiymət, ₼");
    await amount.fill("1");
    await dialog.getByRole("button", { name: "Yadda saxla" }).click();
    await expect(dialog.getByText(/Hədəf yadda saxlandı/)).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto("/az/account");
    const section = page.locator("#price-alerts");
    await expect(section.getByText("Hədəf 1,00 ₼")).toBeVisible();
    await expect(section.getByRole("switch", { name: "E-poçtla da xəbər ver" })).toBeChecked();
    // Store news (#365) is on by default; push is hidden without VAPID keys (sample data).
    await expect(
      section.getByRole("switch", { name: "Sevdiyiniz mağazaların yeni məhsulları" }),
    ).toBeChecked();
    await expect(section.getByRole("switch", { name: "Bu brauzerdə bildiriş göstər" })).toHaveCount(
      0,
    );
    await expectNoA11yViolations(page);
    await section.getByRole("button", { name: /hədəfi sil/ }).click();
    await expect(section.getByText(/Hələ qiymət hədəfi yoxdur/)).toBeVisible();
  });
});

test.describe("interest panels", () => {
  test("merchant sees totals and products", async ({ page }) => {
    const { email, password } = account("merchant");
    await signIn(page, email, password);
    await page.goto("/az/merchant/interest?days=30");
    await expect(page.getByRole("heading", { level: 1, name: "Məhsullara maraq" })).toBeVisible();
    await expect(page.getByRole("link", { name: "30 gün" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByText("Səbətə", { exact: true }).first()).toBeVisible();
    await expectNoA11yViolations(page);
    await shot(page, "merchant-interest");
  });

  test("admin filters by store", async ({ page }) => {
    const { email, password } = account("admin");
    await signIn(page, email, password);
    await page.goto("/az/admin/interest");
    await expect(page.getByRole("heading", { level: 1, name: "Maraq" })).toBeVisible();
    await expect(page.getByLabel("Mağaza")).toBeVisible();
    await expectNoA11yViolations(page);
    await shot(page, "admin-interest");
  });
});
