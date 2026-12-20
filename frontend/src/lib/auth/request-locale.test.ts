import { describe, expect, it } from "vitest";
import { requestLocale } from "./server";

const ask = (headers: Record<string, string>) =>
  requestLocale(new Request("http://localhost/api/auth/login", { headers }));

describe("requestLocale", () => {
  it("takes the page, then the chosen language, then the device's, then az", () => {
    const device = { "accept-language": "ru-RU,ru;q=0.9,en;q=0.8" };
    const chosen = { cookie: "a=1; JEPARLA_LOCALE=en" };
    expect(ask({ referer: "http://localhost/az/login", ...chosen, ...device })).toBe("az");
    expect(ask({ ...chosen, ...device })).toBe("en");
    expect(ask(device)).toBe("ru");
    expect(ask({ "accept-language": "de" })).toBe("az");
    expect(ask({})).toBe("az");
  });
});
