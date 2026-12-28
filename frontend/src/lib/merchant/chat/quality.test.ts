import { describe, expect, it } from "vitest";
import { photoFault, photoStats, SAMPLE_SIDE } from "./quality";

const SIZE = { width: 1600, height: 1600 };
const N = SAMPLE_SIDE / 4;

/** Draws brightness per pixel and says what the chat would. */
function verdict(luma: (x: number, y: number) => number, size = SIZE) {
  const data = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) data.fill(luma(x, y), (y * N + x) * 4, (y * N + x) * 4 + 3);
  return photoFault(size, photoStats(data, N, N));
}

const ring = (x: number, y: number) => {
  const d = Math.hypot(x - N / 2, y - N / 2);
  return d > 25 && d < 32;
};
/** The same ring with edges that fade over many pixels. */
const softRing = (x: number, y: number) => {
  const d = Math.hypot(x - N / 2, y - N / 2);
  return Math.exp(-(((d - 28) / 22) ** 2));
};

describe("photoFault", () => {
  it("finds nothing wrong with a sharp ring on white, on grey or on dark velvet", () => {
    expect(verdict((x, y) => (ring(x, y) ? 120 : 250))).toBeNull();
    expect(verdict((x, y) => (ring(x, y) ? 220 : 128))).toBeNull();
    expect(verdict((x, y) => (ring(x, y) ? 235 : 14))).toBeNull();
    // A silver ring on pure white: almost everything is white, but the ring is there.
    expect(verdict((x, y) => (ring(x, y) ? 190 : 255))).toBeNull();
  });

  it("tells blurry, dark, overexposed and small apart", () => {
    expect(verdict((x, y) => 60 + 160 * softRing(x, y))).toBe("blurry");
    expect(verdict((x, y) => (ring(x, y) ? 55 : 8))).toBe("dark");
    expect(verdict((x, y) => (ring(x, y) ? 240 : 255))).toBe("bright");
    expect(verdict(() => 128, { width: 500, height: 400 })).toBe("small");
    expect(verdict(() => 128, { width: 1200, height: 250 })).toBe("small");
  });

  it("does not judge the sharpness of a flat picture", () => {
    expect(verdict(() => 128)).toBeNull();
  });
});
