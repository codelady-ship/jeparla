import { expect, expectNoA11yViolations, test, waitForHydration } from "./fixtures";

test("a visitor without an account reports a product (#541)", async ({ page }) => {
  await page.goto("/az/products/nisan-uzukleri-gold-585-1");
  const open = page.getByRole("button", { name: "Şikayət et" });
  await waitForHydration(open);
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Məhsul haqqında şikayət" });
  await dialog.getByRole("radio", { name: "Qiymət uyğun deyil" }).check();
  await dialog.getByLabel("Ətraflı (istəyə bağlı)").fill("Test: qiymət fərqlidir");
  await expectNoA11yViolations(page);
  await dialog.getByRole("button", { name: "Göndər" }).click();
  await expect(dialog.getByRole("status")).toContainText("Şikayətiniz göndərildi");
});
