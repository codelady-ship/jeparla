import { account, expect, expectNoA11yViolations, test, waitForHydration } from "./fixtures";

/** The store's own books (#362): the page and its forms open, and axe finds nothing. */
test("the seller's books open, with their forms, without accessibility problems", async ({
  page,
}) => {
  const { email, password } = account("merchant");
  await page.goto("/en/login");
  const field = page.getByLabel("E-mail");
  await waitForHydration(field);
  await field.fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.goto("/az/merchant/crm?month=2026-12");
  await expect(page.getByRole("heading", { name: "Bu ayın nəticəsi" })).toBeVisible();
  await expectNoA11yViolations(page);
  for (const name of ["Satış əlavə et", "Xərc əlavə et"]) {
    const button = page.getByRole("button", { name, exact: true });
    await waitForHydration(button);
    await button.click();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});
