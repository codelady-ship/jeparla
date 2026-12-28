import { describe, expect, it } from "vitest";
import { securityHeaderRules, TOKEN_PAGES } from "./security-headers";

describe("security headers", () => {
  const rules = securityHeaderRules();
  const values = Object.fromEntries(rules[0].headers.map((h) => [h.key, h.value]));

  it("cover every path but the built files, which only get nosniff", () => {
    const general = new RegExp(`^${rules[0].source}$`);
    for (const path of ["/", "/az", "/az/products/x", "/api/reports", "/_next/image"])
      expect(general.test(path), path).toBe(true);
    expect(general.test("/_next/static/chunks/a.js")).toBe(false);
    expect(rules[1].source).toBe("/_next/static/:path*");
    expect(rules[1].headers).toEqual([{ key: "X-Content-Type-Options", value: "nosniff" }]);
  });

  it("keep other sites from framing the pages", () => {
    expect(values["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(values["X-Frame-Options"]).toBe("DENY");
  });

  it("leave location to the site itself", () => {
    expect(values["Permissions-Policy"]).toContain("geolocation=(self)");
  });

  it("keep the strict policy of the QR code file", () => {
    expect(rules[2].source).toBe("/api/merchant/share/qr");
    expect(rules[2].headers[0].value).toContain("default-src 'none'");
  });

  it("send no Referer from the token pages, after the general rule", () => {
    const token = rules.slice(3);
    expect(token).toHaveLength(TOKEN_PAGES.length);
    for (const rule of token) {
      expect(rule.headers).toEqual([{ key: "Referrer-Policy", value: "no-referrer" }]);
    }
  });
});
