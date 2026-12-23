import { describe, expect, it } from "vitest";
import { securityHeaderRules, TOKEN_PAGES } from "./security-headers";

describe("security headers", () => {
  const rules = securityHeaderRules();
  const values = Object.fromEntries(rules[0].headers.map((h) => [h.key, h.value]));

  it("cover every path", () => {
    expect(rules[0].source).toBe("/:path*");
  });

  it("keep other sites from framing the pages", () => {
    expect(values["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(values["X-Frame-Options"]).toBe("DENY");
  });

  it("leave location to the site itself", () => {
    expect(values["Permissions-Policy"]).toContain("geolocation=(self)");
  });

  it("send no Referer from the token pages, after the general rule", () => {
    const token = rules.slice(1);
    expect(token).toHaveLength(TOKEN_PAGES.length);
    for (const rule of token) {
      expect(rule.headers).toEqual([{ key: "Referrer-Policy", value: "no-referrer" }]);
    }
  });
});
