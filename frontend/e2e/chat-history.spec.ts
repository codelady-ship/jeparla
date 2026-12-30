import type { Page } from "@playwright/test";
import {
  expect,
  expectNoA11yViolations,
  isPhone,
  REAL_API,
  test,
  testPassword,
  waitForHydration,
} from "./fixtures";

/**
 * The seller chat kept on the server (#632). The sample data stores nothing, so the server is played here; the rules of
 * the real one are covered by the backend tests.
 */
type Kept = { id: string; at: string; from: "SELLER" | "BOT"; content: Record<string, unknown> };

const DAY = 86_400_000;
const day = (at: string) => new Date(Date.parse(at) + 4 * 3_600_000).toISOString().slice(0, 10);

class Server {
  version = 0;
  state: unknown = null;
  device = "";
  messages: (Kept & { seq: number })[] = [];
  private sorted = () =>
    [...this.messages].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.seq - b.seq);

  async listen(page: Page) {
    await page.route("**/api/merchant/chat", (r) => {
      const all = this.sorted();
      const last = all.findLast((m) => m.from === "SELLER")?.at;
      const messages = last ? all.filter((m) => day(m.at) >= day(last)) : all;
      return r.fulfill({
        json: {
          version: this.version,
          state: this.state,
          messages,
          hasOlder: messages.length < all.length,
        },
      });
    });
    await page.route("**/api/merchant/chat/messages?*", (r) => {
      const all = this.sorted();
      const before = Number(new URL(r.request().url()).searchParams.get("before"));
      const messages = all.slice(
        0,
        all.findIndex((m) => m.seq === before),
      );
      return r.fulfill({ json: { messages, hasOlder: false } });
    });
    await page.route("**/api/merchant/chat/sync", (r) => {
      const body = r.request().postDataJSON();
      for (const m of body.messages as Kept[])
        if (!this.messages.some((k) => k.id === m.id))
          this.messages.push({ ...m, seq: this.messages.length + 1 });
      const stored =
        !body.state || body.baseVersion === this.version || body.device === this.device;
      if (body.state && stored)
        Object.assign(this, {
          state: body.state,
          device: body.device,
          version: this.version + 1,
        });
      return r.fulfill({ json: { version: this.version, stored } });
    });
  }

  /** Time passes: everything written so far is `days` older. */
  age(days: number) {
    for (const m of this.messages) m.at = new Date(Date.parse(m.at) - days * DAY).toISOString();
  }
  has = (text: string) => this.messages.some((m) => m.content.text === text);
}

async function signIn(page: Page, email: string, next: string) {
  await page.goto(`/az/login?next=${next}`);
  const field = page.locator("input[name=email], input[autocomplete*=username]").first();
  await waitForHydration(field);
  await field.fill(email);
  await page.getByLabel("Şifrə", { exact: true }).fill(testPassword());
  await page
    .locator("main form")
    .getByRole("button", { name: /daxil ol/i })
    .click();
  await page.waitForURL(`**/az${next}`);
}

const box = (page: Page) => page.getByRole("textbox", { name: "Mesaj" });
async function say(page: Page, text: string) {
  await box(page).fill(text);
  await page.getByRole("button", { name: "Göndər", exact: true }).click();
}
/** Another device, or the same one after a sign-out: this browser has no chat. */
async function openAgain(page: Page) {
  await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("jeparla-product-chat"))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await page.goto("/az/merchant/chat");
  await waitForHydration(box(page));
}

const shot = async (page: Page, name: string) => {
  const dir = process.env.CHAT_SHOTS;
  if (!dir) return;
  await page.waitForTimeout(300);
  await page.screenshot({
    path: `${dir}/${name}-${page.viewportSize()!.width}.png`,
    fullPage: name.includes("admin"),
  });
};
const dark = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("jeparla-theme", "dark"));

test.describe("chat history", () => {
  test.skip(REAL_API, "the server is played here");

  test("a later visit shows the last day, where it stopped, and the rest when asked", async ({
    page,
  }) => {
    const server = new Server();
    await server.listen(page);
    await signIn(page, "merchant@example.com", "/merchant/chat");
    await waitForHydration(box(page));
    await expect(page.getByRole("heading", { name: "Sonuncu burada qalmışdıq" })).toHaveCount(0);
    await say(page, "Qızıl zəncir 585, 3,2 q");
    await expect.poll(() => server.has("Qızıl zəncir 585, 3,2 q")).toBe(true);
    server.age(1);
    await say(page, "qiymət 450 azn");
    await expect.poll(() => server.has("qiymət 450 azn")).toBe(true);
    // The last save is on its way together with the messages.
    await page.waitForTimeout(1_200);
    server.age(1);

    await openAgain(page);
    const log = page.getByRole("log");
    await expect(page.getByRole("heading", { name: "Sonuncu burada qalmışdıq" })).toBeVisible();
    await expect(log.getByText("Çatışmır: şəkil")).toBeVisible();
    await expect(log.getByText("qiymət 450 azn")).toBeVisible();
    await expect(log.getByText("Qızıl zəncir 585, 3,2 q", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Bu yazışmanı Jeparla komandası da oxuya bilər.")).toBeVisible();
    await expectNoA11yViolations(page);
    await shot(page, "01-satici-sonuncu-gun");

    await page.getByRole("button", { name: "Əvvəlki yazışmalar" }).click();
    await expect(log.getByText("Qızıl zəncir 585, 3,2 q", { exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Əvvəlki yazışmalar" })).toHaveCount(0);
    await expect(log.locator("time[datetime]").first()).toBeAttached();
    await expectNoA11yViolations(page);
    await log.evaluate((el) => (el.scrollTop = 0));
    await shot(page, "02-satici-evvelki-yazismalar");

    await page.getByRole("button", { name: "Davam et" }).click();
    await expect(page.getByRole("button", { name: "Şəkil göndər" })).toBeVisible();
    // One product, with what was written on both days.
    await expect(page.getByRole("article")).toHaveCount(1);
  });

  test("a tab that goes out of sight sends the last message at once", async ({ page }) => {
    const server = new Server();
    await server.listen(page);
    await signIn(page, "merchant@example.com", "/merchant/chat");
    await waitForHydration(box(page));
    await say(page, "Gümüş üzük 925");
    // What a phone says before it closes a tab; the usual pause would take 800 ms.
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect
      .poll(() => server.has("Gümüş üzük 925"), { timeout: 700, intervals: [50] })
      .toBe(true);
  });

  test("the unfinished product form of one store is not shown to another", async ({ page }) => {
    await signIn(page, "merchant@example.com", "/merchant");
    await page.evaluate(() => {
      const draft = JSON.stringify({
        input: { name: "Yad üzük" },
        done: [],
        savedAt: "2026-12-01",
      });
      localStorage.setItem("jeparla-product-draft:new", draft);
      localStorage.setItem("jeparla-product-draft:999:new", draft);
    });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("jeparla-product-draft:new")))
      .toBeNull();
    await expect(page.getByText("Yad üzük")).toHaveCount(0);
  });

  for (const theme of ["light", "dark"] as const)
    test(`the admin reads every day of a chat (${theme})`, async ({ page }) => {
      if (theme === "dark") {
        await dark(page);
        if (isPhone(page)) await page.setViewportSize({ width: 360, height: 740 });
      }
      await signIn(page, "admin@example.com", "/admin");
      const languages = theme === "dark" ? ["az", "en", "ru"] : ["az"];
      for (const locale of languages) {
        await page.goto(`/${locale}/admin/chats?tab=products`);
        await expect(page.locator("main h2, h2").first()).toBeVisible();
        await expect(page.getByRole("list").last()).toBeVisible();
        await expectNoA11yViolations(page);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(0);
        if (locale === "az") await shot(page, `03-admin-sohbetler-${theme}`);
        await page.locator("a[href*='/admin/chats/']").first().click();
        await page.waitForURL(/\/admin\/chats\/\d+$/);
        const chat = page.getByRole("group").filter({ has: page.locator("time[datetime]") });
        await expect(chat.getByText("Qızıl zəncir 585, 3,2 q, 450 azn")).toBeVisible();
        await expect(chat.getByText("Gümüş üzük 925")).toBeVisible();
        await expectNoA11yViolations(page);
        if (locale === "az") await shot(page, `04-admin-yazisma-${theme}`);
      }
    });

  for (const theme of ["light", "dark"] as const)
    test(`the admin sees what waits for a decision (${theme})`, async ({ page }) => {
      if (theme === "dark") {
        await dark(page);
        if (isPhone(page)) await page.setViewportSize({ width: 360, height: 740 });
      }
      await signIn(page, "admin@example.com", "/admin");
      for (const locale of theme === "dark" ? ["az", "en", "ru"] : ["az"]) {
        await page.goto(`/${locale}/admin/notifications`);
        await expect(page.locator("main li, li").filter({ has: page.locator("time") })).toHaveCount(
          6,
        );
        await expectNoA11yViolations(page);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(0);
        if (locale !== "az") continue;
        await expect(page.getByText("4 məhsul")).toBeVisible();
        await expect(page.getByText("Həll olunub")).toHaveCount(1);
        await shot(page, `05-admin-bildirisler-${theme}`);
      }
      // The chat notices lead to their chats.
      await page.locator("a[href*='/admin/chats/']").first().click();
      await page.waitForURL(/\/admin\/chats\/team\/1$/);
      await page.goBack();
      await page.locator("a[href*='/admin/chats/']:not([href*='/team/'])").first().click();
      await page.waitForURL(/\/admin\/chats\/\d+$/);
    });
});
