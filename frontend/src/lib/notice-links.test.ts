import { describe, expect, it } from "vitest";
import { applicationServerKey, tokenFromHash } from "./notice-links";

describe("unsubscribe link token (#365)", () => {
  const token = `42.${"A".repeat(43)}`;

  it("reads the token from the fragment", () => {
    expect(tokenFromHash(`#token=${token}`)).toBe(token);
    expect(tokenFromHash(`token=${token}`)).toBe(token);
  });

  it("rejects anything else", () => {
    expect(tokenFromHash("")).toBeNull();
    expect(tokenFromHash("#token=42")).toBeNull();
    expect(tokenFromHash(`#token=${token}x`)).toBeNull();
    expect(tokenFromHash("#token=<script>")).toBeNull();
  });
});

describe("VAPID key bytes (#365)", () => {
  it("decodes the base64url public key to the 65-byte point", () => {
    const key =
      "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    const bytes = applicationServerKey(key);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(4);
  });
});
