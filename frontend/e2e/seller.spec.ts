import {
  expect,
  expectNoA11yViolations,
  test,
  testPassword,
  uniqueDigits,
  uniqueTaxId,
} from "./fixtures";

const next = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Davam et" }).click();

test.describe("seller sign-up wizard", () => {
  test("rejects a short password and keeps the step", async ({ page }) => {
    await page.goto("/az/sell");
    await page.getByLabel("Ad və soyad").fill("Əli Şükürov");
    await page.getByLabel("Mobil telefon").fill("050 123 45 67");
    await page.getByLabel("Şifrə", { exact: true }).fill("abc1");
    await next(page);
    await expect(page.getByText("Addım 1 / 2", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Şifrə", { exact: true })).toHaveAttribute("aria-invalid", "true");
  });

  test("a shared link cannot skip ahead", async ({ page }) => {
    await page.goto("/az/sell?step=2");
    await expect(page.getByText("Addım 1 / 2", { exact: true })).toBeVisible();
  });

  test("completes both steps, Back keeps the entered data", async ({ page }) => {
    await page.goto("/az/sell");
    await expectNoA11yViolations(page);
    await page.getByLabel("Ad və soyad").fill("Əli Şükürov");
    // The API keeps every sign-up: a new phone, store name and tax id per run.
    await page.getByLabel("Mobil telefon").fill(`050 ${uniqueDigits(7)}`);
    await page.getByLabel("Şifrə", { exact: true }).fill(testPassword());
    await next(page);

    await expect(page.getByRole("heading", { level: 2, name: "Mağaza" })).toBeVisible();
    const store = `Gülşən Zərgər Evi ${uniqueDigits(6)}`;
    await page.getByLabel("Mağazanın adı").fill(store);
    // The account number is filled in already (#562); another one can be typed.
    await expect(page.getByLabel("WhatsApp nömrəsi")).toHaveValue(/^\+99450\d{7}$/);
    await page.getByLabel("WhatsApp nömrəsi").fill("055 765 43 21");
    await page.getByLabel("Şəhər").selectOption({ label: "Gəncə" });
    await page.getByLabel("Ünvan").fill("Nizami küçəsi 12");
    // Optional for every store (#638): without it the legal form is asked.
    await expect(page.getByRole("radio", { name: "Fərdi sahibkar" })).toBeVisible();
    await page.getByLabel("VÖEN").fill(uniqueTaxId());
    // The number says the legal form by itself (#469), so it is not asked.
    await expect(page.getByRole("radio", { name: "Fərdi sahibkar" })).toHaveCount(0);
    await page.getByRole("button", { name: "Geri" }).click();
    await expect(page.getByText("Addım 1 / 2", { exact: true })).toBeVisible();
    await next(page);
    await expect(page.getByLabel("Mağazanın adı")).toHaveValue(store);
    // The seller code of conduct and the seller terms are accepted here (#107, #249).
    await page.getByRole("checkbox", { name: /Satıcı davranış kodeksini/ }).check();
    await page.getByRole("button", { name: "Qeydiyyatı bitir" }).click();
    await expect(
      page
        .getByRole("heading", { level: 2 })
        .filter({ hasText: "Təbriklər! Siz qeydiyyatdan keçdiniz" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
    // Documents are chosen on the last screen; until they are sent, it says so (#535).
    await page.locator('input[type="file"]').setInputFiles({
      name: "vöen-şəhadətnaməsi.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%e2e\n"),
    });
    await expect(page.getByText("vöen-şəhadətnaməsi.pdf").first()).toBeVisible();
    await expect(
      page.getByRole("listitem").filter({ hasText: "Sənədlər" }).filter({ hasText: "Gözlənilir" }),
    ).toBeVisible();
  });
});
