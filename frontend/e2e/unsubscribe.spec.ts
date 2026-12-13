import { expect, expectNoA11yViolations, REAL_API, test } from "./fixtures";

/** One-click unsubscribe from price and store e-mails (#365), with the sample data. */
const TOKEN = `42.${"A".repeat(43)}`;

test.describe("unsubscribe from e-mails", () => {
  test("the e-mail link turns the e-mails off and hides the token", async ({ page }) => {
    test.skip(
      REAL_API,
      "a valid token is signed with the server secret; the sample data accepts any",
    );
    await page.goto(`/az/unsubscribe#token=${TOKEN}`);
    await expect(page.getByRole("heading", { level: 1, name: "Emaillərdən imtina" })).toBeVisible();
    await expect(page.getByText("Qiymət və mağaza emailləri söndürüldü")).toBeVisible();
    expect(page.url()).not.toContain("token");
    await expect(page.getByRole("link", { name: "Bildiriş ayarlarına keç" })).toHaveAttribute(
      "href",
      "/az/account#price-alerts",
    );
    await expectNoA11yViolations(page);
  });

  test("a broken link says so, in English too", async ({ page }) => {
    await page.goto("/en/unsubscribe#token=nope");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "This unsubscribe link does not work",
    );
    await expectNoA11yViolations(page);
  });
});
