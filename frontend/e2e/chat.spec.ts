import type { Page } from "@playwright/test";
import {
  expect,
  expectNoA11yViolations,
  isPhone,
  REAL_API,
  test,
  testPassword,
  uniqueDigits,
  uniqueTaxId,
  waitForHydration,
} from "./fixtures";

/**
 * The seller chat (#611): account, store and the first products by messages and photos. The sample data stores nothing,
 * so uploads and saves are answered here; the rules behind them are covered by the unit and backend tests.
 */
const PHOTOS = [
  "ring-gold-1",
  "ring-silver-1",
  "ring-silver-3",
  "earrings-gold-1",
  "necklace-gold-1",
].map((name) => `public/demo/${name}.jpg`);

/** Counts what the seller does: every tap and every message typed. */
class Hand {
  taps = 0;
  typed = 0;
  characters = 0;
  constructor(readonly page: Page) {}
  async tap(name: string | RegExp, exact = true) {
    this.taps++;
    await this.page.getByRole("button", { name, exact }).click();
  }
  async say(text: string) {
    this.typed++;
    this.taps++;
    this.characters += text.length;
    const box = this.page.getByRole("textbox", { name: "Mesaj" });
    await box.fill(text);
    await this.page.getByRole("button", { name: "Göndər", exact: true }).click();
  }
  /** Opening the camera, taking the picture and confirming it: three taps on a phone. */
  async photo(...files: string[]) {
    this.taps += 3;
    await this.page.getByTestId("chat-gallery").setInputFiles(files);
    await expect(this.page.getByRole("button", { name: /^Şəkli çıxar/ })).toHaveCount(files.length);
  }
}

async function stubApi(page: Page) {
  let draft = 100;
  let product = 500;
  const saved: Record<string, unknown>[] = [];
  const sharing: string[] = [];
  await page.route("**/api/merchant/drafts/uploads", (r) =>
    r.fulfill({ json: { key: "k", url: "/e2e-storage", method: "PUT", headers: {} } }),
  );
  await page.route("**/e2e-storage", (r) => r.fulfill({ status: 200, body: "" }));
  await page.route("**/api/merchant/drafts", (r) =>
    r.fulfill({ status: 201, json: { id: ++draft, imageUrl: "" } }),
  );
  await page.route("**/api/merchant/drafts/*/text", (r) => r.fulfill({ json: {} }));
  // Only the drafts themselves: "drafts/uploads" is answered above.
  await page.route(/\/api\/merchant\/drafts\/\d+$/, (r) => r.fulfill({ status: 204 }));
  await page.route("**/api/merchant/products", async (r) => {
    saved.push(r.request().postDataJSON());
    await r.fulfill({
      status: 201,
      json: { id: ++product, status: "DRAFT", reviewRequested: true },
    });
  });
  await page.route("**/api/merchant/store/video-sharing", async (r) => {
    sharing.push(r.request().postDataJSON().answer);
    await r.fulfill({ json: {} });
  });
  return { saved, sharing };
}

const shot = async (page: Page, name: string) => {
  const dir = process.env.CHAT_SHOTS;
  if (!dir) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/${name}-${page.viewportSize()!.width}.png` });
};

test.describe("seller chat", () => {
  test.skip(REAL_API, "uploads and saves are stubbed");

  test("from nothing to five products in review", async ({ page }) => {
    const { saved, sharing } = await stubApi(page);
    const hand = new Hand(page);
    await page.goto("/az/sell/chat");
    await waitForHydration(page.getByRole("textbox", { name: "Mesaj" }));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mağaza açın");
    await expectNoA11yViolations(page);
    await shot(page, "01-signup");

    await hand.say("Test Satıcı");
    await hand.say(`050${uniqueDigits(7)}`);
    const password = page.getByLabel("Şifrə", { exact: true });
    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toBeFocused();
    await expectNoA11yViolations(page);
    hand.typed++;
    await password.fill(testPassword());
    await hand.tap("Hesab yarat");
    await expect(page.getByText("Hesabınız yarandı.")).toBeVisible();
    await hand.tap("Qızıl, gümüş, brilyant");
    await hand.say("Test zərgərlik");
    await shot(page, "02-city");
    await hand.say("Bakı, Test küçəsi 1");
    await hand.say("1234567890");
    await expect(page.getByRole("alert")).toContainText("VÖEN düzgün deyil");
    hand.typed--;
    hand.taps--;
    await hand.say(uniqueTaxId());
    const open = page.getByRole("button", { name: "Mağazanı aç" });
    const code = page.getByRole("checkbox");
    await expect(code).not.toBeChecked();
    await open.click();
    await expect(page.getByRole("alert")).toContainText("davranış kodeksini qəbul edin");
    await expectNoA11yViolations(page);
    await shot(page, "03-store");
    hand.taps += 2;
    await code.check();
    await open.click();

    await expect(page).toHaveURL(/\/merchant\/chat$/);
    await expect(page.getByText(/Məhsulun şəklini göndərin və altına/)).toBeVisible();
    const signup = { taps: hand.taps, typed: hand.typed };
    await expectNoA11yViolations(page);

    // One photo with its details, as the owner described it.
    await hand.photo(PHOTOS[0]);
    await shot(page, "04-caption");
    await hand.say("Qızıl üzük 585, 3,2 q, 450 azn");
    await expect(page.getByText("Bu nədir?")).toBeVisible();
    await shot(page, "05-question");
    await expectNoA11yViolations(page);
    await hand.tap("Nişan üzükləri");
    await expect(page.getByRole("log").getByText("Tamdır")).toHaveCount(1);
    // A correction in plain words.
    await page.getByRole("textbox", { name: "Mesaj" }).fill("yox, qiymət 480");
    await page.getByRole("button", { name: "Göndər", exact: true }).click();
    await expect(page.getByRole("article").getByText(/480/)).toBeVisible();

    for (const [file, text, kind] of [
      [PHOTOS[1], "Gümüş üzük 925, 4,1 q, 90 azn", "Toy üzükləri"],
      [PHOTOS[2], "Gümüş üzük 925, 5 q, 120 azn", "Digər üzüklər"],
      [PHOTOS[3], "Qızıl sırğa 585, 2,8 q, 520 azn", null],
      [PHOTOS[4], "Qızıl zəncir 585, 6 q, 1100 azn", null],
    ] as const) {
      await hand.photo(file);
      await hand.say(text);
      if (kind) await hand.tap(kind);
      await expect(page.getByText("Hamısı budursa").last()).toBeVisible();
    }
    await expect(page.getByRole("log").getByText("Tamdır")).toHaveCount(5);
    await shot(page, "06-cards");
    await hand.tap("Bitdi");
    const send = page.getByRole("button", { name: "5 məhsulu yoxlamaya göndər" });
    await expect(send).toBeVisible();
    await expectNoA11yViolations(page);
    await shot(page, "07-summary");
    hand.taps++;
    await send.click();

    await expect(page.getByText("5 məhsulunuz yoxlamaya göndərildi.")).toBeVisible();
    // Never "ready" before an admin approved it.
    await expect(page.getByRole("log")).not.toContainText("Kataloqunuz hazırdır");
    await expect(page.getByText(/AI ilə şəkil hazırlanması indi işləmir/)).toBeVisible();
    expect(saved).toHaveLength(5);
    expect(saved[0]).toMatchObject({
      intent: "REVIEW",
      product: {
        name: "Qızıl üzük",
        category: "nisan-uzukleri",
        metal: "GOLD",
        fineness: "2",
        variants: [{ weightGrams: "3.2", price: "480" }],
        images: [{ id: "draft101" }],
      },
    });
    await expect.poll(() => sharing).toEqual(["TOLD"]);
    await shot(page, "08-closing");
    await page.getByRole("button", { name: "Paylaşmayın" }).click();
    await expect(page.getByText(/videolarınızı paylaşmayacağıq/)).toBeVisible();
    expect(sharing).toEqual(["TOLD", "DECLINED"]);
    await expectNoA11yViolations(page);

    test.info().annotations.push({
      type: "steps",
      description: JSON.stringify({
        signup,
        all: { taps: hand.taps, typed: hand.typed, characters: hand.characters },
      }),
    });
    console.log(
      "STEPS",
      JSON.stringify({ signup, taps: hand.taps, typed: hand.typed, characters: hand.characters }),
    );
    // A guard for the promise of a quick start: more steps than this need a reason.
    expect(hand.typed).toBeLessThanOrEqual(11);
  });

  test("a chat goes on after a reload, and nothing private stays in the browser", async ({
    page,
  }) => {
    await stubApi(page);
    await signIn(page);
    const hand = new Hand(page);
    await hand.photo(PHOTOS[0]);
    await hand.say("Qızıl sırğa 585, 450 azn, tel 050 123 45 67");
    await expect(page.getByText("Çəkisi neçə qramdır?")).toBeVisible();
    await expect(page.getByRole("log").getByText("Göndərilir")).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Çəkisi neçə qramdır?")).toBeVisible();
    await waitForHydration(page.getByRole("textbox", { name: "Mesaj" }));
    await hand.say("çoxdur");
    await expect(page.getByText(/Çəkini qramla, bir rəqəmlə yazın/)).toBeVisible();
    await hand.say("3,2");
    // A line with a phone number never becomes the name: the bot offers one.
    await hand.tap("Sırğa, qızıl 585");
    await expect(page.getByRole("log").getByText("Tamdır")).toHaveCount(1);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(
      "123 45 67",
    );
  });

  test("a sign-out leaves nothing of the chat, also of the page kept behind it (#625)", async ({
    page,
  }) => {
    await stubApi(page);
    await signIn(page);
    const hand = new Hand(page);
    await hand.say("Qızıl zəncir 585, 3,2 q, 450 azn");
    await expect(page.getByRole("article")).toHaveCount(1);
    await page.getByRole("link", { name: "Geri", exact: true }).click();
    await page.waitForURL("**/az/merchant");
    const keys = () =>
      page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("jeparla-product")));
    expect(await keys()).toHaveLength(1);
    // Links still being read ahead would be answered for a guest (#650).
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Hesab menyusu" }).filter({ visible: true }).click();
    await page.getByRole("menuitem", { name: "Çıxış" }).click();
    await page.waitForURL(/\/az\/?$/);
    await page.waitForTimeout(1000);
    expect(await keys()).toEqual([]);
  });

  test("a sign-out ends the chat and the product form of every open tab (#648)", async ({
    page,
    context,
  }) => {
    await stubApi(page);
    await signIn(page);
    const hand = new Hand(page);
    await hand.say("Qızıl zəncir 585, 3,2 q, 450 azn");
    await expect(page.getByRole("article")).toHaveCount(1);
    const other = await context.newPage();
    await other.goto("/az/merchant/products/new");
    const drafts = () =>
      other.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith("jeparla-product")),
      );
    await other.evaluate(() =>
      localStorage.setItem("jeparla-product-draft:1:new", JSON.stringify({ input: { name: "X" } })),
    );
    expect(await drafts()).toHaveLength(2);
    const menu = other.getByRole("button", { name: "Hesab menyusu" }).filter({ visible: true });
    await waitForHydration(menu);
    await menu.click();
    await other.getByRole("menuitem", { name: "Çıxış" }).click();
    await other.waitForURL(/\/az\/?$/);
    // The chat's tab loads again, for a guest.
    await page.waitForURL(/\/az\/login/);
    await expect(page.getByText("Qızıl zəncir 585")).toHaveCount(0);
    expect(await drafts()).toEqual([]);
  });

  test("the Back button after a sign-out opens no page of the cabinet", async ({ page }) => {
    await signIn(page);
    await page.getByRole("link", { name: "Geri", exact: true }).click();
    await page.waitForURL("**/az/merchant");
    await page.locator('a[href="/az/merchant/products"]').filter({ visible: true }).first().click();
    await page.waitForURL("**/az/merchant/products");
    // Links still being read ahead would be answered for a guest.
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Hesab menyusu" }).filter({ visible: true }).click();
    await page.getByRole("menuitem", { name: "Çıxış" }).click();
    await page.waitForURL(/\/az\/?$/);
    // The refresh that empties the router's memory follows the redirect.
    await page.waitForTimeout(1000);
    await page.goBack();
    await page.waitForURL(/\/az\/login/);
  });

  test("a cabinet link read ahead for a guest is empty, the page itself leads to the login", async ({
    request,
  }) => {
    const ask = (dest: string) =>
      request.get("/az/merchant/profile", { headers: { "Sec-Fetch-Dest": dest }, maxRedirects: 0 });
    const ahead = await ask("empty");
    expect(ahead.status()).toBe(200);
    expect(await ahead.text()).toBe("");
    const page = await ask("document");
    expect(page.status()).toBe(307);
    expect(page.headers().location).toContain("/az/login?next=%2Fmerchant%2Fprofile");
  });

  test("a blurry photo is told at once and may be kept", async ({ page }) => {
    await stubApi(page);
    await signIn(page);
    const hand = new Hand(page);
    const blurry = await blurred(page);
    await page
      .getByTestId("chat-gallery")
      .setInputFiles({ name: "blur.jpg", mimeType: "image/jpeg", buffer: blurry });
    await expect(page.getByRole("button", { name: /^Şəkli çıxar/ })).toHaveCount(1);
    await hand.say("Qızıl sırğa 585, 3 q, 450 azn");
    await expect(page.getByText(/Şəkil bulanıq çıxıb/)).toBeVisible();
    await shot(page, "09-blurry");
    await expect(page.getByRole("button", { name: "Yenidən çək" })).toBeVisible();
    await hand.tap("Belə saxla");
    await expect(page.getByRole("log").getByText("Tamdır")).toHaveCount(1);
  });

  test("a lost connection is said clearly and the products stay", async ({ page }) => {
    await stubApi(page);
    await signIn(page);
    const hand = new Hand(page);
    await hand.photo(PHOTOS[3]);
    await hand.say("Qızıl sırğa 585, 3 q, 450 azn");
    await expect(page.getByRole("log").getByText("Tamdır")).toHaveCount(1);
    await hand.tap("Bitdi");
    await page.unroute("**/api/merchant/products");
    await page.route("**/api/merchant/products", (r) => r.abort());
    test.info().annotations.push({ type: "allow-refused" });
    await page.getByRole("button", { name: "1 məhsulu yoxlamaya göndər" }).click();
    await expect(
      page
        .getByRole("log")
        .getByText(/Bağlantı alınmadı/)
        .first(),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "1 məhsulu yoxlamaya göndər" })).toBeVisible();
    await expect(page.getByRole("log")).not.toContainText("yoxlamaya göndərildi");
  });

  test("fits the phone: 44 px targets, no sideways scroll, 16 px input", async ({ page }) => {
    test.skip(!isPhone(page));
    await page.setViewportSize({ width: 360, height: 740 });
    await stubApi(page);
    await signIn(page);
    const hand = new Hand(page);
    await hand.photo(PHOTOS[0], PHOTOS[1]);
    await hand.say("Qızıl üzük 585, 3,2 q, 450 azn");
    await expect(page.getByText("Bu nədir?")).toBeVisible();
    await shot(page, "10-small");
    const wide = await page.evaluate(() => {
      const log = document.querySelector("[role=log]")!;
      return [document.documentElement.scrollWidth - innerWidth, log.scrollWidth - log.clientWidth];
    });
    expect(Math.max(...wide)).toBeLessThanOrEqual(0);
    const small = await page.locator("[data-chat-page] :is(button, a):visible").evaluateAll((all) =>
      all
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.height < 43.5 || r.width < 43.5)
        .map(({ el }) => el.getAttribute("aria-label") ?? el.textContent),
    );
    expect(small).toEqual([]);
    expect(
      await page
        .getByRole("textbox", { name: "Mesaj" })
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
    ).toBeGreaterThanOrEqual(16);
    // The site's header and footer are out of the way, also for the keyboard.
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
  });

  test("the page after the chat is visible", async ({ page }) => {
    await page.goto("/az/sell/chat");
    await waitForHydration(page.getByRole("textbox").last());
    await page.getByRole("link", { name: "Geri", exact: true }).click();
    await page.waitForURL("**/az/sell");
    await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
  });

  test("the video notice is in sight while other pieces are unfinished", async ({ page }) => {
    const { sharing } = await stubApi(page);
    await signIn(page);
    const hand = new Hand(page);
    await hand.photo(PHOTOS[3]);
    await hand.say("Qızıl sırğa 585, 2,8 q, 520 azn");
    await expect(page.getByText("Hamısı budursa").last()).toBeVisible();
    for (const file of [PHOTOS[1], PHOTOS[2], PHOTOS[4]]) {
      await hand.photo(file);
      await hand.say("Gümüş sırğa, 3 q, 60 azn");
      await expect(page.getByText("Əyarı neçədir?").last()).toBeVisible();
      await hand.say("bilmirəm");
      await expect(page.getByText("Hamısı budursa").last()).toBeVisible();
    }
    await hand.tap("Bitdi");
    await page.getByRole("button", { name: "1 məhsulu yoxlamaya göndər" }).click();
    await expect(page.getByRole("button", { name: "Paylaşmayın" })).toBeInViewport();
    await expect(page.getByText(/3 məhsul hələ yarımçıqdır/)).toBeInViewport();
    await expect.poll(() => sharing).toEqual(["TOLD"]);
  });

  test("a page left while sending does not report the video notice as seen", async ({ page }) => {
    const { sharing } = await stubApi(page);
    let answered = false;
    await page.route("**/api/merchant/products", async (r) => {
      await new Promise((done) => setTimeout(done, 2500));
      await r.fulfill({ json: { id: 900 } });
      answered = true;
    });
    await signIn(page);
    const hand = new Hand(page);
    await hand.photo(PHOTOS[3]);
    await hand.say("Qızıl sırğa 585, 2,8 q, 520 azn");
    await expect(page.getByText("Hamısı budursa").last()).toBeVisible();
    await hand.tap("Bitdi");
    // The list before sending names the values, not only the piece.
    await expect(page.getByRole("log").getByText(/Sırğalar, Qızıl, 585.*520/)).toBeVisible();
    await page.getByRole("button", { name: "1 məhsulu yoxlamaya göndər" }).click();
    await page.getByRole("link", { name: "Geri", exact: true }).click();
    await page.waitForURL("**/az/merchant");
    await expect.poll(() => answered).toBe(true);
    await page.waitForTimeout(1000);
    expect(sharing).toEqual([]);
  });

  test("dark theme and the other languages at 360 px", async ({ page }) => {
    test.skip(!isPhone(page));
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript(() => localStorage.setItem("jeparla-theme", "dark"));
    await stubApi(page);
    await signIn(page);
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    const hand = new Hand(page);
    await hand.photo(PHOTOS[0]);
    await hand.say("Qızıl üzük 585, 3,2 q, 450 azn");
    await expect(page.getByText("Bu nədir?")).toBeVisible();
    await expectNoA11yViolations(page);
    await shot(page, "11-dark");
    for (const path of [
      "/az/merchant/chat",
      "/en/sell/chat",
      "/ru/sell/chat",
      "/en/merchant/chat",
      "/ru/merchant/chat",
    ]) {
      await page.goto(path);
      const title = page.getByRole("heading", { level: 1 });
      await waitForHydration(page.getByRole("textbox").last());
      await expectNoA11yViolations(page);
      // The title is whole, not cut with dots.
      expect(
        await title.evaluate((el) => el.scrollWidth - el.clientWidth),
        path,
      ).toBeLessThanOrEqual(0);
      await shot(page, `12-dark${path.replaceAll("/", "-")}`);
    }
  });
});

async function signIn(page: Page) {
  await page.goto("/az/login?next=/merchant/chat");
  const field = page.locator("input[name=email], input[autocomplete*=username]").first();
  await waitForHydration(field);
  await field.fill("merchant@example.com");
  await page.getByLabel("Şifrə", { exact: true }).fill(testPassword());
  await page
    .locator("main form")
    .getByRole("button", { name: /daxil ol/i })
    .click();
  await expect(page).toHaveURL(/\/merchant\/chat$/);
  await waitForHydration(page.getByRole("textbox", { name: "Mesaj" }));
  await expect(page.getByText(/Məhsulun şəklini göndərin və altına/)).toBeVisible();
}

/** A demo photo out of focus, made in the page. */
async function blurred(page: Page) {
  const data = await page.evaluate(
    async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1000;
      const ctx = canvas.getContext("2d")!;
      ctx.filter = "blur(14px)";
      ctx.drawImage(img, 0, 0, 1000, 1000);
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    },
    `/${PHOTOS[0].replace("public/", "")}`,
  );
  return Buffer.from(data, "base64");
}
