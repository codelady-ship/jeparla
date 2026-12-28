import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { account, allowNotFound, expect, REAL_API, test, waitForHydration } from "./fixtures";

/**
 * "We delete it at once" (#664): a prepared store that the admin hides or deletes is in no list, search or page of the
 * next visit, although every one of them was in the cache a moment before.
 */
test.skip(!REAL_API, "the cache of the real API");

test("a hidden or deleted store leaves every list and page at once", async ({ page }, info) => {
  test.setTimeout(180_000);
  allowNotFound();
  // The photos of this run live on localhost, and Next resizes no picture of a private address: it answers 400.
  await page.route("**/_next/image?*", (route) =>
    route.fulfill({ path: "public/demo/ring-gold-1.jpg", contentType: "image/jpeg" }),
  );
  const id = `${info.project.name}-${info.retry}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const slug = `kes-yoxlama-${id}`;
  const name = `Keş Yoxlama ${id}`;
  const product = `Yoxlama üzüyü ${id}`;
  const root = info.outputPath("paket");
  mkdirSync(`${root}/images`, { recursive: true });
  copyFileSync("public/demo/ring-gold-1.jpg", `${root}/images/1.jpg`);
  writeFileSync(
    `${root}/stores.csv`,
    `slug,name,instagram,whatsapp,city,kind\n${slug},${name},@kes.yoxlama,+994500000000,Bakı,PRECIOUS\n`,
  );
  writeFileSync(
    `${root}/products.csv`,
    `store_slug,no,name_az,category_slug,metal,images,ai_generated\n${slug},01,${product},uzukler,GOLD,images/1.jpg,false\n`,
  );

  const { email, password } = account("admin");
  await page.goto("/az/login?next=/admin/stores/samples");
  const field = page.getByLabel("E-poçt");
  await waitForHydration(field);
  await field.fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL("**/admin/stores/samples");
  await waitForHydration(page.getByRole("button", { name: "Qovluq seç" }));
  await page.locator('input[type="file"]').setInputFiles(root);
  await page.getByRole("button", { name: "Bazaya yüklə" }).click();
  await expect(page.getByText(/Paket yükləndi/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: `Saytda aç: ${name}` }).click();
  await expect(page.getByText("Səhifə saytda açıldı.")).toBeVisible();

  const places = [
    "/az/stores?q=yoxlama",
    `/az/products?store=${slug}`,
    `/az/categories/uzukler?store=${slug}`,
    `/az/search?q=${encodeURIComponent(product)}`,
    `/az/stores/${slug}`,
    `/az/products/${slug}-01`,
  ];
  const suggest = `/api/suggest?q=${encodeURIComponent(product)}`;
  // Twice: the second answer is the cached one.
  for (const path of [...places, ...places]) {
    await page.goto(path);
    // On a phone the first match is the store's box in the closed filter panel.
    await expect(
      page.getByRole("main").getByText(name).filter({ visible: true }).first(),
    ).toBeVisible();
  }
  expect(await (await page.request.get(suggest)).text()).toContain(`${slug}-01`);

  const gone = async () => {
    for (const path of places) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(name, { exact: true })).toHaveCount(0);
      await expect(page.getByText(product, { exact: true })).toHaveCount(0);
    }
    expect(await (await page.request.get(suggest)).text()).not.toContain(slug);
  };
  const panel = async (action: string) => {
    await page.goto("/az/admin/stores/samples");
    const button = page.getByRole("button", { name: `${action}: ${name}` });
    await waitForHydration(button);
    await button.click();
  };

  await panel("Gizlət");
  await expect(page.getByText("Səhifə gizlədildi.")).toBeVisible();
  await gone();

  await panel("Saytda aç");
  await expect(page.getByText("Səhifə saytda açıldı.")).toBeVisible();
  await page.goto(places[0]);
  await expect(
    page.getByRole("main").getByText(name).filter({ visible: true }).first(),
  ).toBeVisible();

  await panel("Həmişəlik sil");
  await page.getByRole("dialog").getByRole("button", { name: "Həmişəlik sil" }).click();
  await expect(page.getByText("Səhifə və şəkilləri silindi.")).toBeVisible();
  await gone();
});
