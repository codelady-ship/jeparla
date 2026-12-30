import type { Page } from "@playwright/test";
import {
  account,
  expect,
  expectNoA11yViolations,
  REAL_API,
  test,
  waitForHydration,
} from "./fixtures";

async function signIn(page: Page, role: "merchant" | "admin", next: string) {
  const { email, password } = account(role);
  await page.goto("/en/login");
  const field = page.getByLabel("E-mail");
  await waitForHydration(field);
  await field.fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto(next);
}

test.describe("guided WhatsApp message (#361)", () => {
  test("a buyer only chooses, and the answers are in the message", async ({ page }) => {
    await page.goto("/az/products/nisan-uzukleri-gold-585-1");
    const open = page.getByRole("button", { name: "Cavabları seçib yaz" });
    await waitForHydration(open);
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Mağazaya nə yazaq?" });
    await expect(dialog).toBeVisible();
    const send = dialog.getByRole("link", { name: "WhatsApp-da aç" });
    const text = async () => new URL((await send.getAttribute("href"))!).searchParams.get("text")!;
    const plain = await text();
    expect(plain).toContain("nisan-uzukleri-gold-585-1");

    const size = dialog.getByRole("group", { name: "Barmaq ölçüsü" });
    await size.getByRole("button", { name: "17", exact: true }).click();
    // Another answer to the same question takes its place; pressing it again takes it back.
    await size.getByRole("button", { name: "18", exact: true }).click();
    const when = dialog.getByRole("group", { name: "Nə vaxt lazımdır?" });
    await when.getByRole("button", { name: "Bu ay" }).click();
    expect(await text()).toBe(`${plain}\n- Barmaq ölçüsü: 18\n- Nə vaxt lazımdır: Bu ay`);
    await when.getByRole("button", { name: "Bu ay" }).click();
    expect(await text()).toBe(`${plain}\n- Barmaq ölçüsü: 18`);
    await expect(dialog.getByRole("link", { name: "Ölçümü necə bilim?" })).toHaveAttribute(
      "href",
      "/az/size-guide",
    );
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await expectNoA11yViolations(page);
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/guided-${page.viewportSize()!.width}.png`,
      });
  });

  test("a store has a ready reply to each question", async ({ page }) => {
    await signIn(page, "merchant", "/az/merchant/interest");
    await expect(page.getByRole("heading", { name: "Alıcılar nə soruşur" })).toBeVisible();
    const reply = page.getByRole("textbox", { name: "Hazır cavab: Büdcə" });
    await expect(reply).toHaveValue(/^Salam!/);
    await expectNoA11yViolations(page);
    if (process.env.SHOTS)
      await page.screenshot({
        fullPage: true,
        path: `${process.env.SHOTS}/guided-store-${page.viewportSize()!.width}.png`,
      });
    if (!REAL_API) return;
    const save = page
      .getByRole("listitem")
      .filter({ has: reply })
      .getByRole("button", { name: "Yadda saxla" });
    await waitForHydration(save);
    await reply.fill("Salam! Büdcənizə uyğun üç üzük göndərirəm.");
    await save.click();
    await expect(page.getByText("Sizin cavabınız.")).toBeVisible();
    await page.reload();
    await expect(reply).toHaveValue("Salam! Büdcənizə uyğun üç üzük göndərirəm.");
    // Left as it was: the next project reads the same store.
    const back = page.getByRole("button", { name: "Təklifə qayıt" });
    await waitForHydration(back);
    await back.click();
    await expect(page.getByText("Sizin cavabınız.")).toHaveCount(0);
  });

  test("the admin edits a question", async ({ page }) => {
    await signIn(page, "admin", "/az/admin/catalog");
    const edit = page.getByRole("button", { name: /Büdcə/ });
    await waitForHydration(edit);
    await edit.click();
    const dialog = page.getByRole("dialog", { name: "Sualı redaktə et" });
    await expect(dialog.getByRole("textbox", { name: "Cavab 1 (az)" })).toBeVisible();
    await expectNoA11yViolations(page);
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/guided-admin-${page.viewportSize()!.width}.png`,
      });
  });
});
