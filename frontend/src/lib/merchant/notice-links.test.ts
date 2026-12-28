import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const JAVA = join(process.cwd(), "../backend/src/main/java/az/jeparla");
const PAGES = join(process.cwd(), "src/app/[locale]");

/** Every `*_LINK = "/merchant..."` constant the backend writes into a seller's notice. */
function noticeLinks(): string[] {
  const links = readdirSync(JAVA, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".java"))
    .flatMap((file) =>
      [...readFileSync(join(JAVA, file), "utf8").matchAll(/_LINK = "(\/merchant[^"]*)"/g)].map(
        (m) => m[1],
      ),
    );
  return [...new Set(links)];
}

describe("links in seller notices (#580)", () => {
  const links = noticeLinks();

  it("are found in the backend", () => {
    expect(links).toContain("/merchant/profile");
  });

  it.each(links)("%s is a page of the cabinet", (link) => {
    expect(existsSync(join(PAGES, link, "page.tsx"))).toBe(true);
  });
});
