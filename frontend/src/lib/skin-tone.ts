/**
 * Lighter or darker skin on the photo of an AI model (#672). Plain pixel maths, no drawing: `shade` takes the photo
 * and the skin mask of the backend (`ProductImage.skinMask`) and returns the lightest or darkest version of the skin
 * alone, transparent everywhere else. The page lays it over the photo and the slider sets its opacity, so a pixel
 * outside the mask (jewellery, hair, clothes, background) is never touched.
 */

/** Slider range: 0 is the photo itself, + is lighter, - is darker. */
export const TONE_MAX = 100;

type Rgb = [number, number, number];

/** Natural skin colours from light to dark (sRGB 0..255): the way the colour itself changes with the lightness. */
const SKIN: Rgb[] = [
  [240, 210, 192],
  [225, 180, 152],
  [192, 132, 98],
  [140, 88, 65],
  [92, 58, 44],
  [60, 38, 30],
];
/** How far the ends of the slider are, in CIE lightness, and where they stop. */
const LIGHTER = 18;
const DARKER = -20;
const LIGHTEST = 82;
const DARKEST = 30;
/** A mask value below this is noise of the image encoding, not skin. */
const MIN_ALPHA = 8;
/** Pixels the model was sure of: the skin colour is measured on them. */
const SURE_ALPHA = 230;

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** CIE lightness, 0..100. */
export function lightness([r, g, b]: Rgb) {
  const y = 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255);
  return 116 * Math.cbrt(y) - 16;
}

function skinAt(light: number): Rgb {
  const last = SKIN.length - 1;
  if (light >= lightness(SKIN[0])) return SKIN[0];
  for (let i = 0; i < last; i++) {
    const from = lightness(SKIN[i]);
    const to = lightness(SKIN[i + 1]);
    if (light >= to) {
      const t = (from - light) / (from - to);
      return SKIN[i].map((c, k) => c + (SKIN[i + 1][k] - c) * t) as Rgb;
    }
  }
  return SKIN[last];
}

/** The skin colour at the end of the slider; the model keeps her own undertone. */
export function targetColour(skin: Rgb, lighter: boolean): Rgb {
  const now = lightness(skin);
  const goal = lighter
    ? Math.max(now, Math.min(now + LIGHTER, LIGHTEST))
    : Math.min(now, Math.max(now + DARKER, DARKEST));
  const from = skinAt(now);
  const to = skinAt(goal);
  return skin.map((c, k) => Math.min(247, Math.max(5, (c * to[k]) / from[k]))) as Rgb;
}

/** The usual (median) colour of the skin, or null when the mask has no sure pixel. */
export function skinColour(photo: Uint8ClampedArray, mask: Uint8ClampedArray): Rgb | null {
  const counts = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let total = 0;
  for (let i = 0; i < photo.length; i += 4) {
    if (mask[i + 3] < SURE_ALPHA) continue;
    total++;
    for (let c = 0; c < 3; c++) counts[c][photo[i + c]]++;
  }
  if (total === 0) return null;
  return counts.map((count) => {
    let seen = 0;
    return count.findIndex((n) => (seen += n) * 2 >= total);
  }) as Rgb;
}

/**
 * New value of each of the 256 values of a channel. The usual skin value goes to `to`; shadows keep their share of it,
 * and highlights run on to white, so the skin keeps its texture and shine.
 */
function curve(from: number, to: number, lighter: boolean) {
  const m = Math.min(0.98, Math.max(0.02, from / 255));
  const t = to / 255;
  const ratio = t / m;
  const slope = Math.min((ratio * (1 - m)) / (1 - t), lighter ? 1.5 : 2);
  const power = Math.log(t) / Math.log(m);
  return Uint8ClampedArray.from({ length: 256 }, (_, v) => {
    const x = v / 255;
    if (x <= m) return 255 * (lighter ? (x * ratio + x ** power) / 2 : x * ratio);
    const u = (x - m) / (1 - m);
    return 255 * (t + (1 - t) * (slope * u + (1 - slope) * u * u));
  });
}

/**
 * The skin at the light or dark end of the slider, as RGBA pixels: transparent outside the skin. `photo` and `mask` are
 * RGBA pixels of the same size; the mask is in the alpha channel. Null when there is no skin.
 */
export function shade(photo: Uint8ClampedArray, mask: Uint8ClampedArray, lighter: boolean) {
  const skin = skinColour(photo, mask);
  if (!skin) return null;
  const target = targetColour(skin, lighter);
  const curves = skin.map((c, k) => curve(c, target[k], lighter));
  const light = 0.299 * skin[0] + 0.587 * skin[1] + 0.114 * skin[2];
  const out = new Uint8ClampedArray(photo.length);
  for (let i = 0; i < photo.length; i += 4) {
    let alpha = mask[i + 3];
    if (alpha < MIN_ALPHA) continue;
    if (lighter) {
      // Brows, lashes and stray hair over the skin are dark already and stay so.
      const own = (0.299 * photo[i] + 0.587 * photo[i + 1] + 0.114 * photo[i + 2]) / light;
      const e = Math.min(1, Math.max(0, (own - 0.22) / 0.33));
      alpha *= e * e * (3 - 2 * e);
    }
    for (let c = 0; c < 3; c++) out[i + c] = curves[c][photo[i + c]];
    out[i + 3] = alpha;
  }
  return out;
}
