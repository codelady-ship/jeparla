import type { Page } from "@playwright/test";
import {
  expect,
  expectNoA11yViolations,
  REAL_API,
  test,
  testPassword,
  waitForHydration,
} from "./fixtures";

/**
 * Every chat page on a phone, a tablet and a computer: nothing wider than the screen, the input and the newest message
 * in sight. With CHAT_SHOTS every screen is also saved as a picture, light and dark.
 */
const SHOTS = process.env.CHAT_SHOTS;
const SIZES = SHOTS
  ? [
      [360, 740],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1440, 900],
      [1920, 910],
    ]
  : [
      [360, 740],
      [768, 1024],
      [1440, 900],
    ];
const THEMES = SHOTS ? (["light", "dark"] as const) : (["light"] as const);
const LINK = `https://example.com/${"katalog-uzun-unvan".repeat(8)}`;

const box = (page: Page) => page.getByRole("textbox", { name: "Mesaj" });
async function say(page: Page, text: string) {
  await box(page).fill(text);
  await page.getByRole("button", { name: "Göndər", exact: true }).click();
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

async function stubDrafts(page: Page) {
  let draft = 100;
  await page.route("**/api/merchant/drafts/uploads", (r) =>
    r.fulfill({ json: { key: "k", url: "/e2e-storage", method: "PUT", headers: {} } }),
  );
  await page.route("**/e2e-storage", (r) => r.fulfill({ status: 200, body: "" }));
  await page.route("**/api/merchant/drafts", (r) =>
    r.fulfill({ status: 201, json: { id: ++draft, imageUrl: "" } }),
  );
  await page.route("**/api/merchant/drafts/*/text", (r) => r.fulfill({ json: {} }));
}

async function expectFits(page: Page) {
  const wide = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("[role=log], aside")].map(
      (el) => el.scrollWidth - el.clientWidth,
    ),
  );
  expect(Math.max(...wide), "wider than the screen").toBeLessThanOrEqual(0);
  // Big enough for a thumb; a link inside a sentence has the height of its line.
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("[data-chat-page], [data-list-and-chat]")]
      .flatMap((el) => [...el.querySelectorAll("a, button, textarea, input:not([type=file])")])
      .filter((el) => el.checkVisibility() && !el.closest("p"))
      .filter((el) => el.getBoundingClientRect().height < 43.5)
      .map((el) => `${el.getAttribute("aria-label") ?? el.textContent}`),
  );
  expect(small, "too small to tap").toEqual([]);
}

async function expectChatInSight(page: Page) {
  await expectFits(page);
  await expect(box(page)).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      page
        .getByRole("log")
        .evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight)),
    )
    .toBeLessThanOrEqual(1);
}

for (const [width, height] of SIZES)
  for (const theme of THEMES)
    test.describe(`chat at ${width}x${height} (${theme})`, () => {
      test.skip(REAL_API, "uploads and saves are stubbed");
      test.beforeEach(async ({ page }, info) => {
        test.skip((info.project.name === "mobile") !== width < 1024, "the other project has it");
        await page.setViewportSize({ width, height });
        if (theme === "dark")
          await page.addInitScript(() => localStorage.setItem("jeparla-theme", "dark"));
      });
      const shot = async (page: Page, name: string) => {
        if (!SHOTS) return;
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/${name}-${width}x${height}-${theme}.png` });
      };

      test("sign-up", async ({ page }) => {
        await page.goto("/az/sell/chat");
        await waitForHydration(box(page));
        await expectChatInSight(page);
        await shot(page, "01-qeydiyyat");
        await say(page, "Aytən ".repeat(12).trim());
        await expect(page.getByText(/Mobil nömrəniz/)).toBeInViewport();
        await expectChatInSight(page);
        await expectNoA11yViolations(page);
        await shot(page, "02-qeydiyyat-davam");
      });

      test("product chat", async ({ page }) => {
        await stubDrafts(page);
        await signIn(page, "merchant@example.com", "/merchant/chat");
        await waitForHydration(box(page));
        await expectChatInSight(page);
        await shot(page, "03-mehsul");
        await page.getByTestId("chat-gallery").setInputFiles("public/demo/ring-gold-1.jpg");
        await expect(page.getByRole("button", { name: /^Şəkli çıxar/ })).toBeInViewport();
        await expectChatInSight(page);
        await shot(page, "04-mehsul-sekil");
        await say(page, `Qızıl üzük 585, 3,2 q, 450 azn ${LINK}`);
        await expect(page.getByText("Bu nədir?")).toBeInViewport();
        await expectChatInSight(page);
        await shot(page, "05-mehsul-sual");
        await expectNoA11yViolations(page);

        // The keyboard of an Android phone takes the lower part of the page.
        await box(page).focus();
        await page.setViewportSize({ width, height: Math.round(height * 0.55) });
        await expectChatInSight(page);
        await shot(page, "06-mehsul-klaviatura");
      });

      test("admin", async ({ page }) => {
        await signIn(page, "admin@example.com", "/admin");
        // Letters to the team come first (#641); the product chats are the other tab.
        await page.goto("/az/admin/chats");
        await expect(page.locator("a[href*='/admin/chats/team/']").first()).toBeVisible();
        await expectFits(page);
        await page.goto("/az/admin/chats?tab=products");
        const open = page.locator("a[href*='/admin/chats/']").first();
        await expect(open).toBeVisible();
        await expectFits(page);
        await shot(page, "07-admin-siyahi");
        await open.click();
        await page.waitForURL(/\/admin\/chats\/\d+$/);
        const chat = page.getByRole("group").filter({ has: page.locator("time[datetime]") });
        await expect(chat).toBeVisible();
        await expectFits(page);
        // The list is beside the chat only where both have room.
        await expect(page.getByRole("navigation", { name: "Mağazalar" })).toBeVisible({
          visible: width >= 1024,
        });
        await expectNoA11yViolations(page);
        await shot(page, "08-admin-yazisma");
      });
    });

test.describe("chat with a keyboard and a mouse", () => {
  test.skip(REAL_API, "uploads and saves are stubbed");
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop"));

  test("Enter sends, Shift+Enter is a new line, photos are pasted and dropped", async ({
    page,
  }) => {
    await stubDrafts(page);
    await signIn(page, "merchant@example.com", "/merchant/chat");
    await waitForHydration(box(page));
    const give = (type: "paste" | "drop", target: string) =>
      page.locator(target).evaluate(async (el, kind) => {
        const blob = await (await fetch("/demo/ring-gold-1.jpg")).blob();
        const data = new DataTransfer();
        data.items.add(new File([blob], "ring.jpg", { type: "image/jpeg" }));
        const init = { bubbles: true, cancelable: true };
        const event =
          kind === "paste"
            ? new ClipboardEvent("paste", { ...init, clipboardData: data })
            : new DragEvent("drop", { ...init, dataTransfer: data });
        el.dispatchEvent(event);
        return event.defaultPrevented;
      }, type);
    const waiting = page.getByRole("button", { name: /^Şəkli çıxar/ });
    expect(await give("paste", "[data-chat-page] textarea")).toBe(true);
    await expect(waiting).toHaveCount(1);
    expect(await give("drop", "[role=log]")).toBe(true);
    await expect(waiting).toHaveCount(2);

    await box(page).fill("Qızıl üzük 585");
    await box(page).press("Shift+Enter");
    await box(page).pressSequentially("450 azn");
    await expect(box(page)).toHaveValue("Qızıl üzük 585\n450 azn");
    await box(page).press("Enter");
    await expect(box(page)).toHaveValue("");
    await expect(waiting).toHaveCount(0);
    await expect(page.getByRole("complementary").getByRole("listitem").first()).toBeVisible();
  });
});
