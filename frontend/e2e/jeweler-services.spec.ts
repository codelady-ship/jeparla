import { account, expect, REAL_API, test, waitForHydration } from "./fixtures";

/** Repair and buying services of a store (#401), on the sample stores 2 and 5. */
test.describe("jeweler services", () => {
  test("the filter keeps stores that repair and shows whom to call", async ({ page }) => {
    await page.goto("/az/stores");
    const service = page.getByRole("combobox", { name: "Xidmət" });
    await waitForHydration(service);
    await service.selectOption("repair");
    await expect(page).toHaveURL(/\/az\/stores\?service=repair$/);
    const cards = page.getByRole("main").getByRole("article");
    await expect(cards).toHaveCount(2);

    const named = cards.filter({ hasText: "Səməndər Zərgər" });
    await expect(named.getByText("Təmir edir: qızıl və brilyantlı zərgərlik")).toBeVisible();
    await expect(named.getByRole("link", { name: /^Zəng et/ })).toHaveAttribute(
      "href",
      "tel:+994500000011",
    );
    // No repair number of its own: the store's WhatsApp number.
    const unnamed = cards.filter({ hasText: "Lalə Atelye" });
    await expect(unnamed.getByRole("link", { name: /^WhatsApp/ })).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/994500000002\?text=/,
    );
  });

  test("the repair page filters by city and says so when no store matches", async ({ page }) => {
    await page.goto("/en/repair?city=Gəncə");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Find a jeweler: stores that repair jewelry",
    );
    await expect(page.getByRole("heading", { name: "No stores found" })).toBeVisible();
    await page.getByRole("link", { name: "All stores that repair jewelry" }).click();
    await expect(page.getByRole("main").getByRole("article")).toHaveCount(2);
  });

  test("the store page shows the services only when the store has any", async ({ page }) => {
    await page.goto("/en/stores/semender-zerger");
    await expect(page.getByText("Repairs gold and diamond jewelry")).toBeVisible();
    await expect(page.getByText("Buys gold", { exact: true })).toBeVisible();
    await expect(page.getByText("Jeweler's contact, Nümunə Usta:")).toBeVisible();
    await page.goto("/en/stores/ayzer-zerger");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/^(Repairs|Buys) /)).toHaveCount(0);
  });

  test("a bijouterie piece names a jeweler who makes gold jewelry, a gold piece does not", async ({
    page,
  }) => {
    await page.goto("/en/products?kind=FASHION");
    await page.getByRole("main").locator("a[href*='/products/']").first().click();
    const section = page.getByRole("region", { name: "Want a similar piece made in gold?" });
    await expect(section.getByText("This piece is fashion jewelry, not gold.")).toBeVisible();
    await expect(section.getByRole("link", { name: /^WhatsApp/ }).first()).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/994500000011\?text=.*products/,
    );
    await page.goto("/en/products/nisan-uzukleri-gold-585-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(section).toHaveCount(0);
  });

  test("the seller sets a repair contact and is told it is public", async ({ page }) => {
    test.skip(REAL_API, "would change the shared test store");
    const { email, password } = account("merchant");
    await page.goto("/en/login");
    const field = page.getByLabel("E-mail");
    await waitForHydration(field);
    await field.fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/en/merchant/profile");
    const repairs = page.getByRole("group", { name: "We repair" });
    const gold = repairs.getByLabel("Gold jewelry");
    await waitForHydration(gold);
    await expect(page.getByLabel("Jeweler's number")).toHaveCount(0);
    await gold.check();
    await expect(page.getByText(/the name and number you enter will be public/)).toBeVisible();
    await page.getByLabel("Jeweler's number").fill("012 345");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator("#pr-repair-phone-error")).toBeVisible();
    await page.getByLabel("Jeweler's number").fill("050 123 45 67");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByLabel("Jeweler's number")).toHaveValue("+994501234567");
  });
});
