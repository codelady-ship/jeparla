import type { Page } from "@playwright/test";
import { account, expect, expectNoA11yViolations, test, waitForHydration } from "./fixtures";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/en/login");
  const field = page.getByLabel("E-mail");
  await waitForHydration(field);
  await field.fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** The three promo code screens (#442): they open, and axe finds nothing at 390 px and 1440 px. */
for (const [role, path] of [
  ["merchant", "/az/account"],
  ["merchant", "/az/merchant/promo"],
  ["admin", "/az/admin/promo"],
] as const)
  test(`${path} shows promo codes without accessibility problems`, async ({ page }) => {
    const { email, password } = account(role);
    await signIn(page, email, password);
    await page.goto(path);
    await expect(page.getByRole("heading", { name: /promo kod/i }).first()).toBeVisible();
    await expectNoA11yViolations(page);
  });
