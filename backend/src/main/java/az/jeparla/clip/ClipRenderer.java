package az.jeparla.clip;

import az.jeparla.common.onnx.ImageDecoder;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.util.Arrays;

/**
 * Films a product photo with a virtual camera: 15 seconds in three slow shots (moving in, passing close by the
 * item, pulling back) that melt into each other, with the small sway of a hand-held phone. The depth map moves near
 * parts more than far ones, blurs what is out of focus and lets existing highlights catch a passing light. Every
 * pixel comes from the seller's photo; nothing is generated.
 */
public final class ClipRenderer {

    public static final int WIDTH = 720;
    public static final int HEIGHT = 900;
    public static final int FPS = 30;
    public static final int SECONDS = 15;
    public static final int FRAMES = FPS * SECONDS;

    /** The photo is worked on at twice the clip size, so the close shot stays sharp. */
    static final int SW = WIDTH * 2;
    static final int SH = HEIGHT * 2;
    /** Camera shift in photo pixels between the nearest and the farthest point. */
    private static final float PARALLAX = 46f;
    /** A photo pixel is never enlarged more than this: a small photo gets a calmer close shot. */
    private static final float MAX_ENLARGE = 1.7f;
    /** The camera path is computed on this grid and interpolated in between. */
    private static final int STEP = 4;

    /** A single-channel image. */
    public record Plane(int width, int height, float[] values) {
    }

    /** Receives each frame as packed RGB bytes; the array is reused. */
    @FunctionalInterface
    public interface FrameSink {
        void accept(byte[] rgb) throws IOException;
    }

    private record Shot(float start, float end, float x0, float y0, float x1, float y1, float zoom0, float zoom1,
            float orbitX0, float orbitY0, float orbitX1, float orbitY1) {
    }

    private final int[] sharp;
    private final int[] half;
    private final int[] soft;
    private final float[] depth;
    private final float[] item;
    private final float focus;
    private final float[] backdrop;
    private final Shot[] shots;
    private final float[] vignette = new float[WIDTH * HEIGHT];
    private final float[] first = new float[WIDTH * HEIGHT * 3];
    private final float[] second = new float[WIDTH * HEIGHT * 3];

    /**
     * @param photo a photo already cropped to 4:5 ({@link #crop})
     * @param depth its depth map, any size
     */
    public ClipRenderer(BufferedImage photo, Plane depth) {
        BufferedImage scaled = scale(photo);
        this.sharp = scaled.getRGB(0, 0, SW, SH, null, 0, SW);
        this.half = ImageDecoder.resize(scaled, WIDTH, HEIGHT).getRGB(0, 0, WIDTH, HEIGHT, null, 0, WIDTH);
        this.soft = blurred(half, WIDTH, HEIGHT, 5);
        this.depth = blur(blur(resize(depth, WIDTH, HEIGHT), WIDTH, HEIGHT, 4), WIDTH, HEIGHT, 4);
        this.item = item(half, this.depth);
        float[] box = box(this.item);
        this.focus = focus(this.item, this.depth);
        this.backdrop = backdrop(this.soft);
        float cx = box[0] * 2;
        float cy = box[1] * 2;
        float bw = (box[3] - box[2]) * 2;
        float bh = (box[5] - box[4]) * 2;
        float enlarge = (float) SW / photo.getWidth();
        float close = Math.clamp(MAX_ENLARGE * 2 / Math.max(enlarge, 0.5f), 1.45f, 2.1f);
        float mx = cx * 0.6f + SW * 0.2f;
        float my = cy * 0.6f + SH * 0.2f;
        this.shots = new Shot[] {
            new Shot(0f, 6.2f, SW / 2f, SH / 2f, mx, my, 1.08f, 1.32f, -1f, 0.25f, 1f, -0.15f),
            new Shot(5.4f, 10.8f, cx - 0.22f * bw, cy + 0.06f * bh, cx + 0.22f * bw, cy - 0.05f * bh,
                    close * 0.94f, close, 0.8f, 0.4f, -0.8f, -0.3f),
            new Shot(10f, 15f, mx, my, SW / 2f, SH / 2f, 1.42f, 1.08f, 0.9f, -0.35f, 0f, 0f)};
        for (int y = 0; y < HEIGHT; y++) {
            for (int x = 0; x < WIDTH; x++) {
                float dx = 2f * x / WIDTH - 1;
                float dy = 2f * y / HEIGHT - 1;
                vignette[y * WIDTH + x] = 1 - 0.025f * (dx * dx + dy * dy);
            }
        }
    }

    /** Renders all frames in order. */
    public void render(FrameSink sink) throws IOException {
        byte[] out = new byte[WIDTH * HEIGHT * 3];
        for (int n = 0; n < FRAMES; n++) {
            frame(n, out);
            sink.accept(out);
        }
    }

    /** Renders frame {@code n} into {@code out}. */
    void frame(int n, byte[] out) {
        float t = (float) n / FPS;
        Shot from = null;
        Shot to = null;
        for (Shot shot : shots) {
            if (t >= shot.start() && t < shot.end()) {
                if (from == null) {
                    from = shot;
                } else {
                    to = shot;
                }
            }
        }
        draw(from, t, first);
        float mix = 0;
        if (to != null) {
            draw(to, t, second);
            mix = ease((t - to.start()) / (from.end() - to.start()));
        }
        for (int i = 0; i < out.length; i++) {
            float v = mix == 0 ? first[i] : first[i] * (1 - mix) + second[i] * mix;
            out[i] = (byte) Math.clamp(Math.round(v * vignette[i / 3]), 0, 255);
        }
    }

    /** The median colour along the edge of the photo. */
    private static float[] backdrop(int[] photo) {
        int[][] counts = new int[3][256];
        int total = 0;
        for (int y = 0; y < HEIGHT; y++) {
            for (int x = 0; x < WIDTH; x++) {
                if (x < 20 || y < 20 || x >= WIDTH - 20 || y >= HEIGHT - 20) {
                    int rgb = photo[y * WIDTH + x];
                    counts[0][rgb >> 16 & 0xFF]++;
                    counts[1][rgb >> 8 & 0xFF]++;
                    counts[2][rgb & 0xFF]++;
                    total++;
                }
            }
        }
        float[] median = new float[3];
        for (int c = 0; c < 3; c++) {
            int seen = counts[c][0];
            int value = 0;
            while (seen * 2 < total) {
                seen += counts[c][++value];
            }
            median[c] = value;
        }
        return median;
    }

    private void draw(Shot shot, float t, float[] out) {
        float u = (t - shot.start()) / (shot.end() - shot.start());
        u = 0.25f * ease(u) + 0.75f * u;
        float zoom = shot.zoom0() * (float) Math.pow(shot.zoom1() / shot.zoom0(), u);
        float k = 2 / zoom;
        float swayX = (float) (2.2 * Math.sin(t * 1.7) + 1.3 * Math.sin(t * 2.9 + 1));
        float swayY = (float) (1.8 * Math.sin(t * 1.3 + 0.6) + 1.1 * Math.sin(t * 3.3));
        double roll = Math.toRadians(0.35 * Math.sin(t * 0.8 + 0.4));
        float cos = (float) Math.cos(roll) * k;
        float sin = (float) Math.sin(roll) * k;
        float centreX = mix(shot.x0(), shot.x1(), u) + swayX;
        float centreY = mix(shot.y0(), shot.y1(), u) + swayY;
        float orbitX = PARALLAX * mix(shot.orbitX0(), shot.orbitX1(), u);
        float orbitY = PARALLAX * mix(shot.orbitY0(), shot.orbitY1(), u);
        int gw = WIDTH / STEP + 2;
        int gh = HEIGHT / STEP + 2;
        float[] gridX = new float[gw * gh];
        float[] gridY = new float[gw * gh];
        for (int j = 0; j < gh; j++) {
            for (int i = 0; i < gw; i++) {
                float px = i * STEP - WIDTH / 2f;
                float py = j * STEP - HEIGHT / 2f;
                float baseX = centreX + cos * px - sin * py;
                float baseY = centreY + sin * px + cos * py;
                float x = baseX;
                float y = baseY;
                for (int step = 0; step < 6; step++) {
                    float near = sample(depth, WIDTH, HEIGHT, x / 2, y / 2) - focus;
                    x = baseX + orbitX * near;
                    y = baseY + orbitY * near;
                }
                gridX[j * gw + i] = x;
                gridY[j * gw + i] = y;
            }
        }
        // Between the full and the half size copy, so a wide shot does not shimmer.
        float shrink = Math.clamp((k - 1) / 0.85f, 0f, 1f);
        float light = -1f + 2f * (((t + 1.2f) % 7.5f) / 7.5f);
        float[] a = new float[3];
        float[] b = new float[3];
        for (int y = 0; y < HEIGHT; y++) {
            int j = y / STEP;
            float fy = (float) (y % STEP) / STEP;
            for (int x = 0; x < WIDTH; x++) {
                int g = j * gw + x / STEP;
                float fx = (float) (x % STEP) / STEP;
                float sx = (gridX[g] * (1 - fx) + gridX[g + 1] * fx) * (1 - fy)
                        + (gridX[g + gw] * (1 - fx) + gridX[g + gw + 1] * fx) * fy;
                float sy = (gridY[g] * (1 - fx) + gridY[g + 1] * fx) * (1 - fy)
                        + (gridY[g + gw] * (1 - fx) + gridY[g + gw + 1] * fx) * fy;
                colour(sharp, SW, SH, sx, sy, a);
                if (shrink > 0) {
                    colour(half, WIDTH, HEIGHT, sx / 2, sy / 2, b);
                    blend(a, b, shrink);
                }
                float near = sample(depth, WIDTH, HEIGHT, sx / 2, sy / 2);
                float away = Math.abs(near - focus);
                float defocus = Math.clamp((away - 0.22f) / 0.5f, 0f, 1f) * 0.85f;
                if (defocus > 0) {
                    colour(soft, WIDTH, HEIGHT, sx / 2, sy / 2, b);
                    blend(a, b, defocus);
                }
                float q = ((x - WIDTH / 2f) * 0.8f + (y - HEIGHT / 2f) * 0.6f) / WIDTH - light;
                float gain = 0;
                float glint = 0;
                // The light touches the item only, not the plain background at its edge: a glow would show there.
                float lit = Math.clamp((near - focus * 0.55f) / (focus * 0.3f + 0.01f), 0f, 1f);
                if (lit > 0 && Math.abs(q) < 0.45f) {
                    float unlike = Math.max(Math.abs(a[0] - backdrop[0]),
                            Math.max(Math.abs(a[1] - backdrop[1]), Math.abs(a[2] - backdrop[2])));
                    lit *= ease(Math.clamp((unlike - 24) / 60, 0f, 1f));
                    float band = lit * (float) Math.exp(-(q * q) / 0.0256f)
                            * sample(item, WIDTH, HEIGHT, sx / 2, sy / 2);
                    float luma = (0.299f * a[0] + 0.587f * a[1] + 0.114f * a[2]) / 255;
                    float bright = Math.clamp((luma - 0.45f) / 0.5f, 0f, 1f);
                    gain = 0.08f * band;
                    glint = 34 * band * bright * bright;
                }
                int o = (y * WIDTH + x) * 3;
                for (int c = 0; c < 3; c++) {
                    out[o + c] = a[c] * (1 + gain) + glint;
                }
            }
        }
    }

    /** The 4:5 part of a photo around its centre of detail, so an item at the side is not cut off. */
    public static BufferedImage crop(BufferedImage photo) {
        int w = photo.getWidth();
        int h = photo.getHeight();
        int cw = Math.min(w, Math.round(h * 0.8f));
        int ch = Math.min(h, Math.round(cw * 1.25f));
        if (w - cw < 2 && h - ch < 2) {
            return photo;
        }
        int tw = 160;
        int th = Math.max(8, Math.round(160f * h / w));
        int[] small = ImageDecoder.resize(photo, tw, th).getRGB(0, 0, tw, th, null, 0, tw);
        double sum = 1e-6;
        double sx = 0;
        double sy = 0;
        for (int y = 1; y < th - 1; y++) {
            for (int x = 1; x < tw - 1; x++) {
                int i = y * tw + x;
                double edge = Math.abs(luma(small[i + 1]) - luma(small[i - 1]))
                        + Math.abs(luma(small[i + tw]) - luma(small[i - tw]));
                double weight = edge * edge;
                sum += weight;
                sx += weight * x;
                sy += weight * y;
            }
        }
        int x = Math.clamp(Math.round(sx / sum * w / tw - cw / 2.0), 0, w - cw);
        int y = Math.clamp(Math.round(sy / sum * h / th - ch / 2.0), 0, h - ch);
        return photo.getSubimage(x, y, cw, ch);
    }

    /** Halves a much larger photo step by step (bilinear alone would skip pixels), then scales to the work size. */
    private static BufferedImage scale(BufferedImage photo) {
        BufferedImage image = photo;
        while (image.getWidth() > SW * 2) {
            image = ImageDecoder.resize(image, image.getWidth() / 2, image.getHeight() / 2);
        }
        return ImageDecoder.resize(image, SW, SH);
    }

    /** Where the item is: fine detail, more so when it is near; 0 to 1. */
    private static float[] item(int[] rgb, float[] depth) {
        float[] luma = new float[rgb.length];
        for (int i = 0; i < rgb.length; i++) {
            luma[i] = luma(rgb[i]);
        }
        float[] mean = blur(luma, WIDTH, HEIGHT, 6);
        for (int i = 0; i < luma.length; i++) {
            luma[i] = Math.abs(luma[i] - mean[i]);
        }
        float[] detail = blur(blur(luma, WIDTH, HEIGHT, 10), WIDTH, HEIGHT, 10);
        for (int i = 0; i < detail.length; i++) {
            detail[i] *= 0.35f + depth[i];
        }
        float top = Math.max(percentile(detail, 0.9f), 1e-3f);
        for (int i = 0; i < detail.length; i++) {
            detail[i] = Math.min(detail[i] / top, 1f);
        }
        return detail;
    }

    /** Median x, y and the 3rd to 97th percentile box of the item: x, y, left, right, top, bottom. */
    private static float[] box(float[] item) {
        float limit = percentile(item, 0.82f);
        int[] columns = new int[WIDTH];
        int[] rows = new int[HEIGHT];
        int count = 0;
        for (int i = 0; i < item.length; i++) {
            if (item[i] > limit) {
                columns[i % WIDTH]++;
                rows[i / WIDTH]++;
                count++;
            }
        }
        if (count == 0) {
            return new float[] {WIDTH / 2f, HEIGHT / 2f, WIDTH * 0.3f, WIDTH * 0.7f, HEIGHT * 0.3f, HEIGHT * 0.7f};
        }
        return new float[] {at(columns, count * 0.5f), at(rows, count * 0.5f), at(columns, count * 0.03f),
            at(columns, count * 0.97f), at(rows, count * 0.03f), at(rows, count * 0.97f)};
    }

    private static int at(int[] histogram, float rank) {
        float sum = 0;
        for (int i = 0; i < histogram.length; i++) {
            sum += histogram[i];
            if (sum >= rank) {
                return i;
            }
        }
        return histogram.length - 1;
    }

    private static float focus(float[] item, float[] depth) {
        double sum = 0;
        double weights = 1e-6;
        for (int i = 0; i < item.length; i++) {
            double w = item[i] * item[i];
            sum += w * depth[i];
            weights += w;
        }
        return (float) (sum / weights);
    }

    private static float percentile(float[] values, float p) {
        float[] sorted = values.clone();
        Arrays.sort(sorted);
        return sorted[(int) ((sorted.length - 1) * p)];
    }

    private static float[] resize(Plane plane, int width, int height) {
        float[] out = new float[width * height];
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                out[y * width + x] = sample(plane.values(), plane.width(), plane.height(),
                        (x + 0.5f) * plane.width() / width - 0.5f, (y + 0.5f) * plane.height() / height - 0.5f);
            }
        }
        return out;
    }

    /** Box blur with a window of {@code 2 * radius + 1}; edges repeat. */
    static float[] blur(float[] in, int width, int height, int radius) {
        float[] across = new float[in.length];
        for (int y = 0; y < height; y++) {
            blurLine(in, across, y * width, 1, width, radius);
        }
        float[] out = new float[in.length];
        for (int x = 0; x < width; x++) {
            blurLine(across, out, x, width, height, radius);
        }
        return out;
    }

    private static void blurLine(float[] in, float[] out, int start, int stride, int length, int radius) {
        double sum = 0;
        for (int i = -radius; i <= radius; i++) {
            sum += in[start + stride * Math.clamp(i, 0, length - 1)];
        }
        for (int i = 0; i < length; i++) {
            out[start + stride * i] = (float) (sum / (2 * radius + 1));
            sum += in[start + stride * Math.min(i + radius + 1, length - 1)]
                    - in[start + stride * Math.max(i - radius, 0)];
        }
    }

    private static int[] blurred(int[] rgb, int width, int height, int radius) {
        int[] out = new int[rgb.length];
        for (int shift = 16; shift >= 0; shift -= 8) {
            float[] channel = new float[rgb.length];
            for (int i = 0; i < rgb.length; i++) {
                channel[i] = (rgb[i] >> shift) & 0xFF;
            }
            channel = blur(blur(channel, width, height, radius), width, height, radius);
            for (int i = 0; i < rgb.length; i++) {
                out[i] |= Math.clamp(Math.round(channel[i]), 0, 255) << shift;
            }
        }
        return out;
    }

    private static float sample(float[] values, int width, int height, float x, float y) {
        float cx = Math.clamp(x, 0f, width - 1.001f);
        float cy = Math.clamp(y, 0f, height - 1.001f);
        int x0 = (int) cx;
        int y0 = (int) cy;
        float fx = cx - x0;
        float fy = cy - y0;
        int i = y0 * width + x0;
        return (values[i] * (1 - fx) + values[i + 1] * fx) * (1 - fy)
                + (values[i + width] * (1 - fx) + values[i + width + 1] * fx) * fy;
    }

    private static void colour(int[] rgb, int width, int height, float x, float y, float[] out) {
        float cx = Math.clamp(x, 0f, width - 1.001f);
        float cy = Math.clamp(y, 0f, height - 1.001f);
        int x0 = (int) cx;
        int y0 = (int) cy;
        float fx = cx - x0;
        float fy = cy - y0;
        int i = y0 * width + x0;
        float wa = (1 - fx) * (1 - fy);
        float wb = fx * (1 - fy);
        float wc = (1 - fx) * fy;
        float wd = fx * fy;
        int a = rgb[i];
        int b = rgb[i + 1];
        int c = rgb[i + width];
        int d = rgb[i + width + 1];
        out[0] = ((a >> 16) & 0xFF) * wa + ((b >> 16) & 0xFF) * wb + ((c >> 16) & 0xFF) * wc + ((d >> 16) & 0xFF) * wd;
        out[1] = ((a >> 8) & 0xFF) * wa + ((b >> 8) & 0xFF) * wb + ((c >> 8) & 0xFF) * wc + ((d >> 8) & 0xFF) * wd;
        out[2] = (a & 0xFF) * wa + (b & 0xFF) * wb + (c & 0xFF) * wc + (d & 0xFF) * wd;
    }

    private static void blend(float[] a, float[] b, float share) {
        for (int c = 0; c < 3; c++) {
            a[c] = a[c] * (1 - share) + b[c] * share;
        }
    }

    private static float luma(int p) {
        return 0.299f * ((p >> 16) & 0xFF) + 0.587f * ((p >> 8) & 0xFF) + 0.114f * (p & 0xFF);
    }

    private static float mix(float a, float b, float u) {
        return a + (b - a) * u;
    }

    private static float ease(float u) {
        return u * u * u * (u * (6 * u - 15) + 10);
    }
}
