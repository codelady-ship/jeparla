import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import {
  account,
  expect,
  expectNoA11yViolations,
  isPhone,
  REAL_API,
  test,
  waitForHydration,
} from "./fixtures";

/** Pages prepared for stores that have not joined (#646), on the invented sample store. */

const PAGE = "/az/stores/numune-zergerlik";
const LABEL = /Nümunə: bu səhifəni Jeparla mağazanın Instagram paylaşımları/;

async function noSideScroll(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

async function signIn(page: Page) {
  const { email, password } = account("admin");
  await page.goto("/az/login?next=/admin/stores/samples");
  const field = page.getByLabel("E-poçt");
  await waitForHydration(field);
  await field.fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL("**/admin/stores/samples");
}

// The API run has no sample store; `SampleApiTests` covers the server side.
test.skip(REAL_API, "sample data only");

for (const theme of ["light", "dark"] as const) {
  test(`sample store page, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(PAGE);
    const main = page.getByRole("main");
    await expect(main.getByText(LABEL)).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
    await expect(main.getByRole("link", { name: "Instagram səhifəsi" })).toHaveAttribute(
      "href",
      "https://www.instagram.com/numune.zergerlik/",
    );
    await expect(main.locator('a[href*="wa.me"], a[href*="whatsapp"]')).toHaveCount(0);
    await expect(main.getByText("Mağazadan dəqiqləşdirilir: çəki", { exact: true })).toBeVisible();
    await expect(main.getByText("Instagram paylaşımındakı qiymət, 20.11.2026")).toBeVisible();
    await noSideScroll(page);
    await expectNoA11yViolations(page);
  });
}

test("the video of a sample product loads only when it is played, with its AI label", async ({
  page,
}) => {
  let asked = 0;
  page.on("request", (r) => {
    if (r.url().includes("ring-video")) asked++;
  });
  await page.goto(PAGE);
  const card = page.getByRole("main").getByRole("article").first();
  const play = card.getByRole("button", { name: "Videonu oynat: Qaşlı üzük" });
  await waitForHydration(play);
  await play.scrollIntoViewIfNeeded();
  await expect(card.getByText("AI video")).toBeVisible();
  expect(asked).toBe(0);
  await expectNoA11yViolations(page);
  await play.click();
  const video = card.locator("video");
  await expect(video).toBeVisible();
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  await expect(card.getByText("AI video")).toBeVisible();
  await expect.poll(() => asked).toBeGreaterThan(0);
  await noSideScroll(page);
});

test("a store asks for its page to be removed", async ({ page }) => {
  const sent: unknown[] = [];
  await page.route("**/api/samples/*/requests", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await page.goto(PAGE);
  const button = page.getByRole("button", { name: "Səhifəni silin" });
  await waitForHydration(button);
  await button.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Telefon nömrəsi").fill("050");
  await dialog.getByRole("button", { name: "Göndər" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Mobil nömrəni tam yazın");
  await expectNoA11yViolations(page);
  await dialog.getByLabel("Telefon nömrəsi").fill("050 111 22 33");
  await dialog.getByRole("button", { name: "Göndər" }).click();
  await expect(page.getByText("Silmə sorğunuz göndərildi.")).toBeVisible();
  expect(sent).toEqual([{ kind: "REMOVE", phone: "050 111 22 33", note: "" }]);
});

test("sample stores and products are listed apart from the real ones", async ({ page }) => {
  await page.goto("/az/stores");
  const stores = page.getByRole("region", { name: "Nümunə səhifələr" });
  await expect(stores.getByText(LABEL)).toBeVisible();
  await noSideScroll(page);
  await page.goto("/az/products?category=sirgalar");
  const products = page.getByRole("region", { name: "Nümunə səhifələrdəki məhsullar" });
  await expect(products.getByRole("listitem")).toHaveCount(1);
  await expect(products.getByText("Mağaza hələ qoşulmayıb", { exact: true })).toBeVisible();
  await noSideScroll(page);
  await expectNoA11yViolations(page);
  await page.goto("/az/products?category=sirgalar&minPrice=10");
  await expect(page.locator("main article").first()).toBeVisible();
  await expect(products).toHaveCount(0);
  const map = await page.request.get("/sitemap.xml");
  expect(await map.text()).not.toContain("numune-zergerlik");
});

test("admin previews a package, imports it and gets the links", async ({ page }, info) => {
  const root = info.outputPath("paket");
  mkdirSync(`${root}/images/a`, { recursive: true });
  writeFileSync(
    `${root}/stores.csv`,
    "slug,name,instagram,kind\nyeni-magaza,Yeni Mağaza,yeni.magaza,PRECIOUS\n",
  );
  writeFileSync(
    `${root}/products.csv`,
    "store_slug,no,name_az,category_slug,images,ai_generated,video\nyeni-magaza,01,Üzük,uzukler,images/a/1.jpg,false,1.mp4\n",
  );
  writeFileSync(`${root}/images/a/1.jpg`, "photo");
  writeFileSync(`${root}/1.mp4`, "video");

  const calls: string[] = [];
  await page.route("**/api/admin/sample-stores/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/admin/sample-stores", "");
    calls.push(`${request.method()} ${path}`);
    if (path === "/import") {
      const { dryRun, stores } = request.postDataJSON();
      const [image] = stores[0].products[0].images;
      return route.fulfill({
        json: {
          dryRun,
          stores: [
            {
              slug: "yeni-magaza",
              name: "Yeni Mağaza",
              state: "NEW",
              products: 1,
              productsNew: 1,
              productsChanged: 0,
              productsHidden: 0,
              photosToUpload: 1,
              videosToUpload: 1,
              gaps: { metal: 1, fineness: 1, weight: 1, price: 1 },
              errors: [],
              missing: dryRun ? [] : [{ productId: 5, position: 0, ...image }],
              missingVideos: dryRun ? [] : [{ productId: 5, ...stores[0].products[0].video }],
            },
          ],
        },
      });
    }
    if (path.endsWith("/uploads"))
      return route.fulfill({
        json: { key: "k", url: "/api/admin/sample-stores/storage", method: "PUT", headers: {} },
      });
    if (path === "/1/link")
      return route.fulfill({
        json: {
          url: "https://jeparla.test/az/sell/chat#token=abc",
          expiresAt: "2027-01-11T09:00:00Z",
        },
      });
    return route.fulfill({ status: 204 });
  });

  await signIn(page);
  await expect(page.getByText("Silmə sorğusu")).toBeVisible();
  await noSideScroll(page);
  await expectNoA11yViolations(page);
  const choose = page.getByRole("button", { name: "Qovluq seç" });
  await waitForHydration(choose);
  await page.locator('input[type="file"]').setInputFiles(root);
  await expect(
    page.getByText("1 məhsul: 1 yeni, 0 dəyişən. Yüklənəcək şəkil: 1, video: 1."),
  ).toBeVisible();
  expect(calls).toEqual(["POST /import"]);
  await page.getByRole("button", { name: "Bazaya yüklə" }).click();
  await expect(page.getByText(/Paket yükləndi/)).toBeVisible();
  // The files go up side by side: only their own steps have an order.
  const of = (kind: string) => calls.filter((c) => c.includes(`/products/5/${kind}`));
  expect(calls.slice(0, 2)).toEqual(["POST /import", "POST /import"]);
  expect(calls.filter((c) => c === "PUT /storage")).toHaveLength(2);
  expect(of("images")).toEqual(["POST /products/5/images/uploads", "POST /products/5/images"]);
  expect(of("video")).toEqual(["POST /products/5/video/uploads", "POST /products/5/video"]);

  await page.getByText("Məhsullar: 3, gizli: 1").click();
  await expect(page.getByText("Yeni şəkil gözləyir, səhifədə görünmür")).toBeVisible();
  await noSideScroll(page);
  await expectNoA11yViolations(page);
  if (process.env.SAMPLE_SHOTS)
    await page
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: "Nümunə Zərgərlik" }) })
      .screenshot({
        path: `${process.env.SAMPLE_SHOTS}/09-admin-mehsul-gizlet-${info.project.name}.png`,
      });
  await page.getByRole("button", { name: "Gizlət: Qaşlı üzük" }).click();
  await expect(page.getByText("Məhsul səhifədən gizlədildi.")).toBeVisible();
  expect(calls).toContain("PUT /1/products/1/status");
  await page.getByRole("button", { name: "Göstər: Gümüş zəncir" }).click();
  await expect(page.getByText("Məhsul səhifədə görünür.")).toBeVisible();

  await page.getByRole("button", { name: "Yeni link: Nümunə Zərgərlik" }).click();
  const links = page.getByRole("textbox", { name: "Hazır linklər" });
  await expect(links).toHaveValue(
    "Nümunə Zərgərlik\n+994500000000\nhttps://jeparla.test/az/stores/numune-zergerlik\nhttps://jeparla.test/az/sell/chat#token=abc",
  );
  await expectNoA11yViolations(page);
});

test("the link opens the chat with the page's answers and leaves the address bar", async ({
  page,
}) => {
  const token = "a".repeat(43);
  await page.route("**/api/samples/invite", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ token });
    await route.fulfill({
      json: {
        slug: "numune-zergerlik",
        name: "Nümunə Zərgərlik",
        sellerKind: "PRECIOUS",
        city: "Bakı",
        address: "Nizami küçəsi 10",
        whatsapp: "+994 50 *** ** 33",
        productCount: 2,
      },
    });
  });
  let store: { sampleToken?: string } = {};
  await page.route("**/api/merchant/store", async (route) => {
    store = route.request().postDataJSON();
    await route.fulfill({ json: { storeSaved: false, errors: { sampleToken: "Link işləmir" } } });
  });
  await page.goto(`/az/sell/chat#token=${token}`);
  await expect(page.getByText(/üçün bu səhifəni hazırlamışıq: 2 məhsul/)).toBeVisible();
  expect(page.url()).not.toContain("token");
  await expectNoA11yViolations(page);

  const input = page.getByRole("textbox");
  await input.fill("Aysel Məmmədova");
  await input.press("Enter");
  // Only the masked number of the page is named: the owner types the whole one.
  await expect(page.getByText(/nömrəsi bizdə \+994 50 \*\*\* \*\* 33 idi/)).toBeVisible();
  await input.fill("050 111 22 33");
  await input.press("Enter");
  await page.locator("#chat-password").fill("Gizli-sifre-1");
  await page.getByRole("button", { name: "Hesab yarat" }).click();
  await page.getByRole("button", { name: "VÖEN yoxdur" }).click();
  await page.getByRole("button", { name: "Fərdi sahibkar" }).click();
  await expect(page.getByRole("button", { name: /Mağaza: Nümunə Zərgərlik/ })).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Mağazanı aç" }).click();
  // The server refused the link: it is dropped and the chat says so.
  await expect(page.getByText(/Bu link artıq işləmir/)).toBeVisible();
  expect(store.sampleToken).toBe(token);
  expect(await page.evaluate(() => sessionStorage.getItem("jeparla-sample-link"))).toBeNull();
  if (isPhone(page)) await noSideScroll(page);
});
