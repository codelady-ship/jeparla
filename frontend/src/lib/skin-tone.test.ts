import { describe, expect, it } from "vitest";
import { lightness, shade, skinColour, targetColour } from "./skin-tone";

type Pixel = [number, number, number];
const SKIN: Pixel = [194, 130, 88];
const GOLD: Pixel = [212, 170, 90];
const photo = (...pixels: Pixel[]) =>
  Uint8ClampedArray.from(pixels.flatMap(([r, g, b]) => [r, g, b, 255]));
const mask = (...alpha: number[]) => Uint8ClampedArray.from(alpha.flatMap((a) => [0, 0, 0, a]));
const pixel = (data: Uint8ClampedArray, i: number) => [...data.slice(i * 4, i * 4 + 3)] as Pixel;

describe("skin tone", () => {
  it("measures the skin colour on sure pixels only", () => {
    expect(skinColour(photo(SKIN, SKIN, SKIN, GOLD), mask(255, 255, 255, 0))).toEqual(SKIN);
    expect(skinColour(photo(SKIN, GOLD), mask(100, 0))).toBeNull();
  });

  it("is transparent outside the mask, so jewellery is never painted", () => {
    for (const lighter of [true, false]) {
      // 5: noise of the image encoding.
      const out = shade(photo(SKIN, GOLD, GOLD), mask(255, 0, 5), lighter)!;
      expect([out[3], out[7], out[11]]).toEqual([255, 0, 0]);
    }
  });

  it("brings the skin to a clearly lighter and a clearly darker natural colour", () => {
    const now = lightness(SKIN);
    const up = lightness(pixel(shade(photo(SKIN), mask(255), true)!, 0));
    const down = lightness(pixel(shade(photo(SKIN), mask(255), false)!, 0));
    expect(up - now).toBeGreaterThan(14);
    expect(now - down).toBeGreaterThan(14);
    // Skin stays skin: red over green over blue, neither grey nor orange.
    for (const lighter of [true, false]) {
      const [r, g, b] = targetColour(SKIN, lighter);
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b);
    }
  });

  it("has ends: very light skin gets no lighter, very dark skin no darker", () => {
    expect(targetColour([244, 220, 205], true)).toEqual([244, 220, 205]);
    expect(targetColour([60, 38, 30], false)).toEqual([60, 38, 30]);
  });

  it("keeps the order of light and shadow, white shine and dark brows", () => {
    const shades: Pixel[] = [
      [30, 20, 15],
      [120, 75, 50],
      SKIN,
      SKIN,
      SKIN,
      [235, 200, 170],
      [255, 255, 255],
    ];
    for (const lighter of [true, false]) {
      const out = shade(photo(...shades), mask(...shades.map(() => 255)), lighter)!;
      const light = shades.map((_, i) => lightness(pixel(out, i)));
      expect(light).toEqual([...light].sort((a, b) => a - b));
      expect(pixel(out, 6)).toEqual([255, 255, 255]);
    }
    // A brow is not lightened.
    expect(shade(photo(...shades), mask(...shades.map(() => 255)), true)![3]).toBe(0);
  });

  it("gives nothing for a mask without skin", () => {
    expect(shade(photo(GOLD), mask(0), true)).toBeNull();
  });
});
