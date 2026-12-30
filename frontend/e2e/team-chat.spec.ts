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
 * Writing to the Jeparla team (#641). The sample data stores nothing, so the server is played here; who may read what is
 * covered by the backend tests.
 */
type Message = {
  seq: number;
  id: string;
  at: string;
  from: "WRITER" | "TEAM";
  text: string;
  product: null;
};

class Server {
  name: string | null = null;
  seen = 0;
  messages: Message[] = [];
  /** Signed in, with a guest's conversation in the same browser: its unread answers. */
  guestUnread: number | null = null;
  add(from: Message["from"], text: string, id: string = crypto.randomUUID()) {
    const seq = this.messages.length + 1;
    this.messages.push({ seq, id, at: new Date().toISOString(), from, text, product: null });
  }
  private unread = () => this.messages.filter((m) => m.from === "TEAM" && m.seq > this.seen).length;
  private chat = (messages = this.messages) => ({
    writer: this.guestUnread === null ? "GUEST" : "CUSTOMER",
    guestUnread: this.guestUnread,
    name: this.name,
    status: this.messages.length > 0 ? "OPEN" : null,
    messages,
    hasOlder: false,
    unread: this.unread(),
  });

  async listen(page: Page) {
    await page.route("**/api/team-chat", (r) => r.fulfill({ json: this.chat() }));
    await page.route("**/api/team-chat/new?*", (r) => {
      const after = Number(new URL(r.request().url()).searchParams.get("after"));
      return r.fulfill({ json: this.chat(this.messages.filter((m) => m.seq > after)) });
    });
    await page.route("**/api/team-chat/unread-count", (r) =>
      r.fulfill({ json: { unread: this.unread() } }),
    );
    await page.route("**/api/team-chat/read", (r) => {
      this.seen = r.request().postDataJSON().seq;
      return r.fulfill({ status: 204 });
    });
    await page.route("**/api/team-chat/guest", (r) => {
      const { name, message } = r.request().postDataJSON();
      this.name = name;
      this.add("WRITER", message.text, message.id);
      return r.fulfill({ json: this.chat() });
    });
    await page.route("**/api/team-chat/messages", (r) => {
      const { id, text } = r.request().postDataJSON();
      this.add("WRITER", text, id);
      return r.fulfill({ json: this.chat() });
    });
  }
}

const fits = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);

const dark = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("jeparla-theme", "dark"));

test.describe("chat with the Jeparla team", () => {
  test.skip(REAL_API, "the server is played here");

  for (const theme of ["light", "dark"] as const)
    test(`a guest writes and sees the answer (${theme})`, async ({ page }) => {
      if (theme === "dark") await dark(page);
      if (isPhone(page)) await page.setViewportSize({ width: 390, height: 844 });
      const server = new Server();
      await server.listen(page);

      await page.goto("/az/contact");
      const link = page.locator("main a[href$='/contact/chat']");
      await expect(link).toHaveText("Bizə yazın");
      await link.click();
      await page.waitForURL(/\/az\/contact\/chat$/);
      const send = page.getByRole("button", { name: "Göndər", exact: true });
      await waitForHydration(send);
      await expectNoA11yViolations(page);
      await fits(page);

      await send.click();
      await expect(page.getByText("Bu sahəni doldurun.")).toHaveCount(3);
      await page.getByLabel("Adınız").fill("Leyla");
      await page.getByLabel("Telefon və ya e-poçt").fill("leyla@example.com");
      await page.getByLabel("Mesajınız").fill("<b>Salam</b>");
      await send.click();
      // Plain text: what was typed is shown as typed.
      await expect(page.getByText("<b>Salam</b>")).toBeVisible();
      await expect(page.getByText(/^Avtomatik bildiriş/)).toBeVisible();

      const box = page.getByRole("textbox", { name: "Mesaj" });
      await box.fill("Bir sualım da var");
      await page.getByRole("button", { name: "Göndər", exact: true }).click();
      await expect(page.getByText("Bir sualım da var")).toBeVisible();
      expect(server.messages).toHaveLength(2);

      // The team answers while the person is on another page: the contact page says so.
      await page.goto("/az/about");
      server.add("TEAM", "Buyurun, soruşun");
      await page.goto("/az/contact");
      await expect(page.locator("main a[href$='/contact/chat']")).toContainText("1");
      await page.goto("/az/contact/chat");
      await expect(page.getByRole("heading", { name: "Sonuncu burada qalmışdıq" })).toBeVisible();
      await expect(page.getByText("Buyurun, soruşun").first()).toBeVisible();
      await expect.poll(() => server.seen).toBe(3);
      await expectNoA11yViolations(page);
      await fits(page);
    });

  test("a signed-in writer is told where the guest's conversation is", async ({ page }) => {
    const server = new Server();
    server.guestUnread = 1;
    await server.listen(page);
    await page.goto("/az/contact/chat");
    await expect(page.getByText("Orada 1 oxunmamış cavab var.")).toBeVisible();
    await expectNoA11yViolations(page);
    await fits(page);
  });

  test("the admin sees who wrote and reads a conversation", async ({ page }) => {
    if (isPhone(page)) await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/az/login?next=/admin/chats");
    const email = page.locator("input[name=email], input[autocomplete*=username]").first();
    await waitForHydration(email);
    await email.fill("admin@example.com");
    await page.getByLabel("Şifrə", { exact: true }).fill(testPassword());
    await page
      .locator("main form")
      .getByRole("button", { name: /daxil ol/i })
      .click();
    await page.waitForURL("**/az/admin/chats");
    await expect(page.getByText("1 söhbət cavab gözləyir.")).toBeVisible();
    // What was written is read only in the conversation, where it is audited (#707).
    await expect(page.getByText(/filial əlavə etmək/)).toHaveCount(0);
    await expectNoA11yViolations(page);
    await fits(page);

    await page.locator("a[href$='/admin/chats/team/1']").click();
    await page.waitForURL(/\/admin\/chats\/team\/1$/);
    await expect(page.getByRole("log").getByText(/filial əlavə etmək/)).toBeVisible();
    const answer = page.getByRole("textbox", { name: "Cavab", exact: true });
    await waitForHydration(answer);
    await expect(page.getByRole("button", { name: "Cavabı göndər" })).toBeDisabled();
    await answer.fill("Salam");
    await expect(page.getByRole("button", { name: "Cavabı göndər" })).toBeEnabled();
    await expectNoA11yViolations(page);
    await fits(page);
  });
});
