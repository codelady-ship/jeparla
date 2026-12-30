import {
  account,
  expect,
  expectNoA11yViolations,
  isPhone,
  test,
  waitForHydration,
} from "./fixtures";

/** The admin panel and the seller cabinet on a phone: one menu button, nothing wider than the screen. */
for (const [role, home, next] of [
  ["admin", "/admin", "/admin/interest"],
  ["merchant", "/merchant", "/merchant/products"],
] as const) {
  test(`the sections of ${home} fit the screen and open from it`, async ({ page }) => {
    const { email, password } = account(role);
    await page.goto(`/az/login?next=${home}`);
    const field = page.locator("input[name=email], input[autocomplete*=username]").first();
    await waitForHydration(field);
    await field.fill(email);
    await page.getByLabel("Şifrə", { exact: true }).fill(password);
    await page
      .locator("main form")
      .getByRole("button", { name: /daxil ol/i })
      .click();
    await page.waitForURL(`**/az${home}`);

    const nav = page.locator("nav:has(#section-nav-list)");
    const button = nav.getByRole("button");
    const link = nav.locator(`a[href$="${next}"]`);
    const phone = isPhone(page);
    if (phone) {
      await waitForHydration(button);
      await expect(link).toBeHidden();
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expectNoA11yViolations(page);
    } else await expect(button).toBeHidden();
    await link.click();
    await page.waitForURL(`**/az${next}`);
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute("href", `/az${next}`);
    if (!phone) return;
    await expect(link).toBeHidden();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
  });
}
