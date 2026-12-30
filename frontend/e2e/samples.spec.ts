import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import {
  account,
  allowNotFound,
  expect,
  expectNoA11yViolations,
  isPhone,
  REAL_API,
  test,
  waitForHydration,
} from "./fixtures";

/** Pages prepared for stores that have not joined (#646), on the invented sample store. */

const STORE = "Uydurma Zərgərlik";
const PAGE = "/az/stores/uydurma-zergerlik";
const SOURCE = "Mağaza hələ təsdiqləməyib. Məlumat onun Instagram səhifəsindəndir.";

async function noSideScroll(page: Page) {
  // Polled: right after a resize the page may still have its old layout.
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0);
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
  test(`page of a store that has not joined, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(PAGE);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: STORE })).toBeVisible();
    await expect(main.getByText(SOURCE)).toBeVisible();
    await expect(main.getByText(/nümunə/i)).toHaveCount(0);
    await expect(page).not.toHaveTitle(/nümunə/i);
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
    await expect(main.getByRole("link", { name: /^Instagram: @uydurma/ })).toHaveAttribute(
      "href",
      "https://www.instagram.com/uydurma.zergerlik/",
    );
    await expect(main.getByRole("link", { name: "WhatsApp ilə yaz" })).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/994500000000\?text=/,
    );
    await expect(main.getByRole("article")).toHaveCount(2);
    await expect(main.getByText("Qiyməti soruşun")).toBeVisible();
    await noSideScroll(page);
    await expectNoA11yViolations(page);
  });

  test(`product page of a store that has not joined, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(PAGE);
    await page.getByRole("main").getByRole("link", { name: "Halqa sırğa" }).click();
    await page.waitForURL("**/az/products/uydurma-zergerlik-02");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "Halqa sırğa" })).toBeVisible();
    // The store page before it stays in the document, hidden.
    await expect(main.getByText(SOURCE).filter({ visible: true })).toHaveCount(1);
    // Without a price the question about it is the chosen one, and it goes to the store with the page's address.
    const write = main.getByRole("link", { name: "WhatsApp ilə mağazaya yaz" });
    const text = decodeURIComponent((await write.getAttribute("href"))!);
    expect(text).toContain("wa.me/994500000000");
    expect(text).toContain("son qiymətini");
    expect(text).toContain("/az/products/uydurma-zergerlik-02");
    // Nothing that needs a number of the store's own product or a check.
    // The similar products under it have theirs.
    const own = page.locator("article:has(> nav) > div").first();
    await expect(own.getByRole("heading", { name: "Halqa sırğa" })).toBeVisible();
    await expect(own.getByRole("button", { name: /səbət|seçilmiş|müqayisə/i })).toHaveCount(0);
    await expect(own.getByText(/yoxlanılıb|nümunə/i)).toHaveCount(0);
    await noSideScroll(page);
    await expectNoA11yViolations(page);
  });
}

test("the product's address answers, is not indexed, and an unknown one is a 404", async ({
  page,
}) => {
  await page.goto("/az/products/uydurma-zergerlik-01");
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
  await expect(page.getByText("Instagram paylaşımındakı qiymət, 20.11.2026")).toBeVisible();
  const missing = await page.request.get("/az/products/uydurma-zergerlik-99");
  expect(missing.status()).toBe(404);
});

test("the video is a frame of the gallery and loads only when it is played", async ({ page }) => {
  let asked = 0;
  page.on("request", (r) => {
    if (r.url().includes("ring-video")) asked++;
  });
  await page.goto("/az/products/uydurma-zergerlik-01");
  const play = page.getByRole("button", { name: "Videonu oynat: Qaşlı üzük" });
  if (isPhone(page)) {
    // The third frame: two swipes.
    const carousel = page.locator("[aria-roledescription=carousel]");
    await waitForHydration(carousel);
    const touch = { pointerType: "touch", clientY: 300 };
    for (let i = 0; i < 2; i++) {
      await carousel.dispatchEvent("pointerdown", { ...touch, clientX: 300 });
      await carousel.dispatchEvent("pointerup", { ...touch, clientX: 100 });
      await page.waitForTimeout(400);
    }
  }
  await waitForHydration(play);
  expect(asked).toBe(0);
  await play.click();
  await expect(page.locator("video")).toBeVisible();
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

test("the store and its products stand among the others", async ({ page }) => {
  await page.goto("/az/stores");
  const main = page.getByRole("main");
  await expect(main.getByRole("region", { name: /nümunə/i })).toHaveCount(0);
  await expect(main.getByRole("article").filter({ hasText: STORE })).toHaveCount(1);
  await noSideScroll(page);

  await page.goto("/az/products?category=sirgalar&city=Bakı&q=halqa&store=uydurma-zergerlik");
  const card = main.getByRole("article").filter({ hasText: STORE });
  await expect(card).toHaveCount(1);
  await expect(main.getByText("1 məhsul", { exact: true })).toBeVisible();
  await expect(card.getByRole("button")).toHaveCount(0);
  await expectNoA11yViolations(page);

  // By price it takes its place among the real ones.
  await page.goto("/az/products?category=uzukler&minPrice=420&maxPrice=420&sort=price_asc");
  await expect(card).toHaveCount(1);
  // A question it cannot answer leaves it out.
  await page.goto("/az/products?category=uzukler&inStock=true&store=uydurma-zergerlik");
  await expect(main.getByText("Bu filtrlərlə məhsul tapılmadı")).toBeVisible();
  await expect(card).toHaveCount(0);

  await page.goto("/az/search?q=uydurma");
  await expect(main.getByRole("article").filter({ hasText: STORE })).toHaveCount(3);
  const map = await page.request.get("/sitemap.xml");
  expect(await map.text()).not.toContain("uydurma-zergerlik");
});

const SHOTS = process.env.STORE_SHOTS;
test("screenshots", async ({ page }) => {
  test.skip(!SHOTS, "only when asked for");
  const width = page.viewportSize()!.width;
  for (const [name, path] of [
    ["magaza-yeni", PAGE],
    ["magaza-adi", "/az/stores/ayzer-zerger"],
    ["mehsul-qiymetli", "/az/products/uydurma-zergerlik-01"],
    ["mehsul-qiymetsiz", "/az/products/uydurma-zergerlik-02"],
    ["magazalar", "/az/stores?city=Bakı"],
    ["kataloq", "/az/products?category=sirgalar"],
  ]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.addStyleTag({
      content: ".reveal,[data-reveal]{opacity:1!important;transform:none!important}",
    });
    await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
  }
});

test("admin opens a store from a package in one step and gets the links", async ({
  page,
}, info) => {
  // The page is looked up first, and there is none yet.
  allowNotFound();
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
  let saved: Record<string, unknown> | null = null;
  await page.route("**/api/admin/sample-stores/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/admin/sample-stores", "");
    calls.push(`${request.method()} ${path}`);
    if (path === "/intake/match")
      return saved
        ? route.fulfill({
            json: {
              state: "SAME",
              slug: "yeni-magaza",
              id: 7,
              status: "DRAFT",
              page: saved,
              products: [5],
            },
          })
        : route.fulfill({ status: 404, json: {} });
    if (path === "/7/status") return route.fulfill({ json: { id: 7, status: "OPEN" } });
    if (path === "/import") {
      const { dryRun, stores } = request.postDataJSON();
      saved = stores[0];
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
  const folder = page.locator("input[webkitdirectory]");
  await waitForHydration(folder);
  await folder.setInputFiles(root);
  await expect(page.getByText("Saytda açıldı", { exact: true })).toBeVisible();
  // The files go up side by side: only their own steps have an order.
  const of = (kind: string) => calls.filter((c) => c.includes(`/products/5/${kind}`));
  expect(calls.slice(0, 2)).toEqual(["POST /intake/match", "POST /import"]);
  expect(calls.at(-1)).toBe("PUT /7/status");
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
      .filter({ has: page.getByRole("heading", { name: "Uydurma Zərgərlik" }) })
      .screenshot({
        path: `${process.env.SAMPLE_SHOTS}/09-admin-mehsul-gizlet-${info.project.name}.png`,
      });
  await page.getByRole("button", { name: "Gizlət: Qaşlı üzük" }).click();
  await expect(page.getByText("Məhsul səhifədən gizlədildi.")).toBeVisible();
  expect(calls).toContain("PUT /1/products/1/status");
  await page.getByRole("button", { name: "Göstər: Gümüş zəncir" }).click();
  await expect(page.getByText("Məhsul səhifədə görünür.")).toBeVisible();

  await page.getByRole("button", { name: "Yeni link: Uydurma Zərgərlik" }).click();
  const links = page.getByRole("textbox", { name: "Hazır linklər" });
  await expect(links).toHaveValue(
    "Uydurma Zərgərlik\n+994500000000\nhttps://jeparla.test/az/stores/uydurma-zergerlik\nhttps://jeparla.test/az/sell/chat#token=abc",
  );
  await expectNoA11yViolations(page);
});

test("admin opens a store from photos, asked only for its name", async ({ page }, info) => {
  let saved: { name: string; products: object[] } | null = null;
  const imports: { ownFiles: boolean; stores: { products: Record<string, unknown>[] }[] }[] = [];
  await page.route("**/api/admin/sample-stores/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/admin/sample-stores", "");
    if (path === "/intake/match")
      return route.fulfill({
        json: saved
          ? { state: "SAME", slug: "yeni", id: 7, status: "DRAFT", page: saved, products: [5, 6] }
          : { state: "NEW", slug: "yeni", page: null, products: [] },
      });
    if (path === "/import") {
      const body = request.postDataJSON();
      imports.push(body);
      saved = body.stores[0];
      return route.fulfill({
        json: {
          dryRun: false,
          stores: [
            {
              state: "NEW",
              gaps: { metal: 2, fineness: 2, weight: 2, price: 2 },
              errors: [],
              missing: [],
              missingVideos: [],
            },
          ],
        },
      });
    }
    if (path === "/7/status") return route.fulfill({ json: { id: 7, status: "OPEN" } });
    return route.fulfill({ status: 204 });
  });

  await signIn(page);
  const files = page.locator('input[type="file"]:not([webkitdirectory])');
  await waitForHydration(files);
  await files.setInputFiles(["public/demo/ring-gold-1.jpg", "public/demo/earrings-gold-2.jpg"]);
  await page.getByLabel("Mağazanın adı").fill("Yeni Mağaza");
  await page.getByRole("button", { name: "Davam et" }).click();
  await expect(page.getByText("Saytda açıldı", { exact: true })).toBeVisible();

  // Nothing was written about the pieces, so nothing is claimed.
  expect(imports).toHaveLength(1);
  expect(imports[0].ownFiles).toBe(true);
  expect(imports[0].stores[0].products).toHaveLength(2);
  for (const p of imports[0].stores[0].products)
    expect(p).toMatchObject({ metal: "", fineness: "", weightGrams: "", price: "" });
  await expect(page.getByText(/Əlaqə tapılmadı/)).toBeVisible();

  await page.getByText("Düzəliş et", { exact: true }).click();
  await page.getByLabel("Qiymət, AZN").first().fill("120,5");
  const { width, height } = page.viewportSize()!;
  for (const w of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width: w, height });
    await noSideScroll(page);
    if (process.env.SAMPLE_SHOTS && info.project.name === "desktop")
      await page.screenshot({
        path: `${process.env.SAMPLE_SHOTS}/10-admin-yukleme-${w}.png`,
        fullPage: true,
      });
  }
  await page.setViewportSize({ width, height });
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Yadda saxla" }).click();
  await expect(page.getByText("Düzəlişlər saxlanıldı.")).toBeVisible();
  expect(imports[1].stores[0].products[0]).toMatchObject({ price: "120.5" });
});

test("the link opens the chat with the page's answers and leaves the address bar", async ({
  page,
}) => {
  const token = "a".repeat(43);
  await page.route("**/api/samples/invite", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ token });
    await route.fulfill({
      json: {
        slug: "uydurma-zergerlik",
        name: "Uydurma Zərgərlik",
        sellerKind: "PRECIOUS",
        city: "Bakı",
        address: "Nizami küçəsi 10",
        whatsapp: "+994 50 *** ** 33",
        productCount: 4,
        products: ["01", "02", "03", "04"].map((ref) => ({
          ref,
          name: { az: `Uydurma üzük ${ref}`, en: "", ru: "" },
          categorySlug: "nisan-uzukleri",
          metal: "GOLD",
          material: null,
          fineness: ref === "02" ? null : 585,
          weightGrams: "3.200",
          size: "17",
          price: ref === "02" ? null : { amount: "450.00", currency: "AZN" },
          image: null,
          ownPhoto: ref === "01",
        })),
      },
    });
  });
  let store: { sampleToken?: string } = {};
  await page.route("**/api/merchant/store", async (route) => {
    store = route.request().postDataJSON();
    await route.fulfill({ json: { storeSaved: false, errors: { sampleToken: "Link işləmir" } } });
  });
  await page.goto(`/az/sell/chat#token=${token}`);
  await expect(page.getByText(/üçün bu səhifəni hazırlamışıq: 4 məhsul/)).toBeVisible();
  // What the store has to add to each product is said before the sign-up (#735).
  await expect(page.getByText("Çatmır: sizin şəkliniz, əyar, qiymət")).toBeVisible();
  await expect(page.getByText("Uydurma üzük 04")).toHaveCount(0);
  await page.getByRole("button", { name: "Hamısını göstər (4)" }).click();
  await expect(page.getByText("Uydurma üzük 04")).toBeVisible();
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
  await expect(page.getByRole("button", { name: /Mağaza: Uydurma Zərgərlik/ })).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Mağazanı aç" }).click();
  // The server refused the link: it is dropped and the chat says so.
  await expect(page.getByText(/Bu link artıq işləmir/)).toBeVisible();
  expect(store.sampleToken).toBe(token);
  expect(await page.evaluate(() => sessionStorage.getItem("jeparla-sample-link"))).toBeNull();
  if (isPhone(page)) await noSideScroll(page);
});
