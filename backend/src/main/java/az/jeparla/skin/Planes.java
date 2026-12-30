package az.jeparla.skin;

import java.util.Arrays;

/** Small image operations on one-channel float pictures, row by row, edges repeated. */
final class Planes {

    private Planes() {
    }

    /** Average over the area each target pixel covers; for making a picture smaller. */
    static float[] shrink(float[] in, int width, int height, int toWidth, int toHeight) {
        float[] out = new float[toWidth * toHeight];
        for (int y = 0; y < toHeight; y++) {
            int y0 = (int) ((long) y * height / toHeight);
            int y1 = Math.max(y0 + 1, (int) ((long) (y + 1) * height / toHeight));
            for (int x = 0; x < toWidth; x++) {
                int x0 = (int) ((long) x * width / toWidth);
                int x1 = Math.max(x0 + 1, (int) ((long) (x + 1) * width / toWidth));
                float sum = 0;
                for (int sy = y0; sy < y1; sy++) {
                    for (int sx = x0; sx < x1; sx++) {
                        sum += in[sy * width + sx];
                    }
                }
                out[y * toWidth + x] = sum / ((y1 - y0) * (x1 - x0));
            }
        }
        return out;
    }

    /** Bilinear resize, pixel centres aligned; for making a picture larger. */
    static float[] enlarge(float[] in, int width, int height, int toWidth, int toHeight) {
        float[] out = new float[toWidth * toHeight];
        for (int y = 0; y < toHeight; y++) {
            float fy = (y + 0.5f) * height / toHeight - 0.5f;
            for (int x = 0; x < toWidth; x++) {
                out[y * toWidth + x] = sample(in, width, height, (x + 0.5f) * width / toWidth - 0.5f, fy);
            }
        }
        return out;
    }

    static float sample(float[] in, int width, int height, float x, float y) {
        float cx = Math.clamp(x, 0, width - 1);
        float cy = Math.clamp(y, 0, height - 1);
        int x0 = (int) cx;
        int y0 = (int) cy;
        int x1 = Math.min(x0 + 1, width - 1);
        int y1 = Math.min(y0 + 1, height - 1);
        float wx = cx - x0;
        float wy = cy - y0;
        return (in[y0 * width + x0] * (1 - wx) + in[y0 * width + x1] * wx) * (1 - wy)
                + (in[y1 * width + x0] * (1 - wx) + in[y1 * width + x1] * wx) * wy;
    }

    /** Two box blurs of radius {@code r}: close to a Gaussian, at the same cost for every radius. */
    static float[] blur(float[] in, int width, int height, int r) {
        return box(box(in, width, height, r), width, height, r);
    }

    private static float[] box(float[] in, int width, int height, int r) {
        float[] rows = new float[in.length];
        for (int y = 0; y < height; y++) {
            boxLine(in, rows, y * width, 1, width, r);
        }
        float[] out = new float[in.length];
        for (int x = 0; x < width; x++) {
            boxLine(rows, out, x, width, height, r);
        }
        return out;
    }

    private static void boxLine(float[] in, float[] out, int from, int step, int n, int r) {
        double sum = 0;
        for (int i = -r; i <= r; i++) {
            sum += in[from + Math.clamp(i, 0, n - 1) * step];
        }
        int size = 2 * r + 1;
        for (int i = 0; i < n; i++) {
            out[from + i * step] = (float) (sum / size);
            sum += in[from + Math.min(i + r + 1, n - 1) * step] - in[from + Math.max(i - r, 0) * step];
        }
    }

    /** Largest value in a square of radius {@code r} around each pixel. */
    static float[] dilate(float[] in, int width, int height, int r) {
        float[] rows = new float[in.length];
        for (int y = 0; y < height; y++) {
            maxLine(in, rows, y * width, 1, width, r);
        }
        float[] out = new float[in.length];
        for (int x = 0; x < width; x++) {
            maxLine(rows, out, x, width, height, r);
        }
        return out;
    }

    /** Smallest value in a square of radius {@code r} around each pixel. */
    static float[] erode(float[] in, int width, int height, int r) {
        return negate(dilate(negate(in), width, height, r));
    }

    private static float[] negate(float[] in) {
        float[] out = new float[in.length];
        for (int i = 0; i < in.length; i++) {
            out[i] = -in[i];
        }
        return out;
    }

    private static void maxLine(float[] in, float[] out, int from, int step, int n, int r) {
        for (int i = 0; i < n; i++) {
            float max = Float.NEGATIVE_INFINITY;
            for (int k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) {
                max = Math.max(max, in[from + k * step]);
            }
            out[from + i * step] = max;
        }
    }

    /** {@code (v - from) / (to - from)}, kept within 0..1. */
    static float ramp(float v, float from, float to) {
        return Math.clamp((v - from) / (to - from), 0f, 1f);
    }

    /**
     * Clears the connected pieces of {@code mask} (above {@code level}) in which {@code certainty} nowhere passes
     * {@code needed}.
     */
    static void keepCertainPieces(float[] mask, float[] certainty, int width, int height, float level, float needed) {
        boolean[] seen = new boolean[mask.length];
        int[] piece = new int[mask.length];
        for (int start = 0; start < mask.length; start++) {
            if (seen[start] || mask[start] <= level) {
                continue;
            }
            int size = 0;
            piece[size++] = start;
            seen[start] = true;
            float best = 0;
            for (int next = 0; next < size; next++) {
                int at = piece[next];
                best = Math.max(best, certainty[at]);
                int x = at % width;
                int y = at / width;
                for (int ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
                    for (int nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
                        int near = ny * width + nx;
                        if (!seen[near] && mask[near] > level) {
                            seen[near] = true;
                            piece[size++] = near;
                        }
                    }
                }
            }
            if (best <= needed) {
                for (int i = 0; i < size; i++) {
                    mask[piece[i]] = 0;
                }
            }
        }
    }

    static float[] filled(int size, float value) {
        float[] out = new float[size];
        Arrays.fill(out, value);
        return out;
    }
}
