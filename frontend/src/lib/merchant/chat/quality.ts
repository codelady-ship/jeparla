/**
 * What the chat says about a photo at once (#611): blurry, too dark, overexposed or too small. Measured on a small copy
 * in the browser, nothing is sent anywhere, and only a hint: the seller may keep the photo. The API's own check
 * (`PhotoQuality`) stays as it is.
 *
 * The limits were set on 248 pictures of real pieces (no false alarm) and on blurred, darkened and overexposed copies
 * of them. They miss a slightly soft photo rather than blame a good one: a plain polished ring has few edges, velvet is
 * dark and a studio background is white, and none of these is a fault.
 */

export type PhotoFault = "small" | "blurry" | "dark" | "bright";

/** Same as the API (`PhotoQuality`): a smaller photo is refused there. */
const MIN_LONG_SIDE = 600;
const MIN_SHORT_SIDE = 300;
/** Longest side of the measured copy. */
export const SAMPLE_SIDE = 480;
const TILES = 6;
/** Laplacian variance of the second sharpest tile, over the photo's own contrast squared (x 10 000). */
const BLUR_LIMIT = 20;
/** Under this contrast there is nothing to judge the sharpness by. */
const MIN_RANGE = 20;

export type PhotoStats = {
  /** Mean brightness, 0-255. */
  mean: number;
  /** Brightness under which 0.5% and 99.5% of the pixels are. */
  low: number;
  high: number;
  /** Share of (almost) white pixels. */
  white: number;
  /** Infinity when it cannot be judged. */
  sharpness: number;
};

/** Measures RGBA pixels (row-major). */
export function photoStats(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PhotoStats {
  const total = width * height;
  const luma = new Float32Array(total);
  const histogram = new Uint32Array(256);
  let sum = 0;
  for (let i = 0; i < total; i++) {
    const y = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    luma[i] = y;
    sum += y;
    histogram[Math.round(y)]++;
  }
  const under = (share: number) => {
    let n = 0;
    for (let v = 0; v < 256; v++) if ((n += histogram[v]) >= share * total) return v;
    return 255;
  };
  const low = under(0.005);
  const high = under(0.995);
  const variances: number[] = [];
  for (let ty = 0; ty < TILES; ty++)
    for (let tx = 0; tx < TILES; tx++)
      variances.push(
        laplacianVariance(luma, width, {
          x0: Math.max(1, Math.floor((tx * width) / TILES)),
          x1: Math.min(width - 1, Math.floor(((tx + 1) * width) / TILES)),
          y0: Math.max(1, Math.floor((ty * height) / TILES)),
          y1: Math.min(height - 1, Math.floor(((ty + 1) * height) / TILES)),
        }),
      );
  variances.sort((a, b) => b - a);
  const range = high - low;
  return {
    mean: total ? sum / total : 0,
    low,
    high,
    white: (histogram[252] + histogram[253] + histogram[254] + histogram[255]) / (total || 1),
    sharpness: range < MIN_RANGE ? Infinity : (variances[1] / (range * range)) * 10_000,
  };
}

function laplacianVariance(
  luma: Float32Array,
  width: number,
  { x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number },
): number {
  let n = 0;
  let mean = 0;
  let squares = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * width + x;
      const value = luma[i - 1] + luma[i + 1] + luma[i - width] + luma[i + width] - 4 * luma[i];
      n++;
      const d = value - mean;
      mean += d / n;
      squares += d * (value - mean);
    }
  return n ? squares / n : 0;
}

/** The one fault worth saying: light first, because a dark photo often looks blurry too. */
export function photoFault(size: { width: number; height: number }, s: PhotoStats) {
  const { width, height } = size;
  if (Math.max(width, height) < MIN_LONG_SIDE || Math.min(width, height) < MIN_SHORT_SIDE)
    return "small" satisfies PhotoFault;
  // Dark even where it is brightest: a gold ring on black velvet still shines.
  if (s.mean < 60 && s.high < 110) return "dark" satisfies PhotoFault;
  // Almost all white and nothing darker left of the piece itself.
  if (s.white > 0.6 && s.low > 225) return "bright" satisfies PhotoFault;
  if (s.sharpness < BLUR_LIMIT) return "blurry" satisfies PhotoFault;
  return null;
}
