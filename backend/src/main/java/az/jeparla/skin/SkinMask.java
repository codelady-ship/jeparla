package az.jeparla.skin;

import az.jeparla.common.onnx.ImageDecoder;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Path2D;
import java.awt.image.BufferedImage;
import java.awt.image.DataBufferByte;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Optional;
import javax.imageio.ImageIO;

/**
 * Finds the skin in a photo of a model (#672).
 *
 * <p>The person model works on 256 x 256 pixels, so it says where the skin roughly is; the photo itself decides the
 * edges: every unsure pixel goes to the class (skin, hair, clothes, background, jewellery) whose colours around it fit
 * best. Near jewellery only smooth, skin-coloured pixels count, so metal and stones keep their colour: a missed rim of
 * skin is preferred to a painted ring. Eyes, lips and teeth are cut out along the face landmarks.
 */
final class SkinMask {

    /** Longest side of the mask; the page scales it to the photo. */
    static final int MAX_SIDE = 960;
    /** Less skin than this part of the photo is not worth a slider (or is a warm reflection on a product photo). */
    static final float MIN_SHARE = 0.04f;
    /** With this much face in the photo its eyes and lips must be found, otherwise there is no mask. */
    private static final float FACE_SHARE = 0.004f;

    private static final int SKIN = 0;
    private static final int JEWELLERY = 4;
    private static final int KINDS = 5;
    /** Statistics of the colours around a pixel are taken on a picture this many times smaller. */
    private static final int REDUCE = 4;

    private static final int[] LIPS = {61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39,
        40, 185};
    private static final int[] RIGHT_EYE = {33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246};
    private static final int[] LEFT_EYE = {263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466};
    private static final int LEFT_CORNER = 263;
    private static final int RIGHT_CORNER = 33;

    private final SkinModels models;
    private final int width;
    private final int height;
    /** Red, green, blue, 0..1. */
    private final float[][] rgb;

    private SkinMask(SkinModels models, BufferedImage photo) {
        this.models = models;
        double scale = Math.min(1, (double) MAX_SIDE / Math.max(photo.getWidth(), photo.getHeight()));
        this.width = Math.max(1, (int) Math.round(photo.getWidth() * scale));
        this.height = Math.max(1, (int) Math.round(photo.getHeight() * scale));
        this.rgb = channels(photo, width, height);
    }

    /** The mask as a PNG whose alpha is "how much skin", or empty when the photo shows too little skin. */
    static Optional<byte[]> of(byte[] photo, SkinModels models) throws IOException {
        SkinMask work = new SkinMask(models, ImageDecoder.decode(photo));
        float[] mask = work.compute();
        return mask == null ? Optional.empty() : Optional.of(png(mask, work.width, work.height));
    }

    private static float[][] channels(BufferedImage photo, int width, int height) {
        int w = photo.getWidth();
        int h = photo.getHeight();
        float[][] out = new float[3][];
        int[] row = new int[w];
        for (int c = 0; c < 3; c++) {
            float[] plane = new float[w * h];
            for (int y = 0; y < h; y++) {
                photo.getRGB(0, y, w, 1, row, 0, w);
                for (int x = 0; x < w; x++) {
                    plane[y * w + x] = ((row[x] >> (16 - 8 * c)) & 0xFF) / 255f;
                }
            }
            out[c] = w == width && h == height ? plane : Planes.shrink(plane, w, h, width, height);
        }
        return out;
    }

    private float[] compute() throws IOException {
        if (width < 64 || height < 64) {
            return null;
        }
        float[] whole = run(0, 0, width, height, false);
        float[][] prior = prior(whole);
        float share = 0;
        for (float p : prior[SKIN]) {
            share += p > 0.5f ? 1 : 0;
        }
        if (share / prior[SKIN].length < MIN_SHARE) {
            return null;
        }
        float[] features = features(whole);
        if (features == null) {
            return null;
        }
        float[] mask = refine(prior);
        float sum = 0;
        for (int i = 0; i < mask.length; i++) {
            mask[i] *= 1 - features[i];
            sum += mask[i];
        }
        return sum / mask.length < MIN_SHARE ? null : mask;
    }

    // ---- The person model ------------------------------------------------------------------------------------

    /** The classes of a part of the photo, 256 x 256. */
    private float[] run(int x, int y, int w, int h, boolean mirrored) throws IOException {
        int size = SkinModels.SIZE;
        float[] input = new float[size * size * 3];
        for (int c = 0; c < 3; c++) {
            float[] part = new float[w * h];
            for (int row = 0; row < h; row++) {
                System.arraycopy(rgb[c], (y + row) * width + x, part, row * w, w);
            }
            // Area averages: a plain bilinear resize of a large photo skips pixels.
            float[] small = w >= size && h >= size ? Planes.shrink(part, w, h, size, size)
                    : Planes.enlarge(part, w, h, size, size);
            for (int i = 0; i < small.length; i++) {
                int at = mirrored ? i - i % size + size - 1 - i % size : i;
                input[at * 3 + c] = small[i];
            }
        }
        float[] out = models.classes(input);
        if (!mirrored) {
            return out;
        }
        float[] back = new float[out.length];
        for (int i = 0; i < size * size; i++) {
            int from = i - i % size + size - 1 - i % size;
            System.arraycopy(out, from * SkinModels.CLASSES, back, i * SkinModels.CLASSES, SkinModels.CLASSES);
        }
        return back;
    }

    /**
     * How likely each kind is at each pixel: the mean of the whole photo, its mirror image and two overlapping closer
     * looks (upper left, lower right), which together miss less than one look.
     */
    private float[][] prior(float[] whole) throws IOException {
        float[][] sum = new float[KINDS][width * height];
        float[] weight = new float[width * height];
        add(sum, weight, whole, 0, 0, width, height, 0.5f);
        add(sum, weight, run(0, 0, width, height, true), 0, 0, width, height, 0.5f);
        int w = (int) (width * 0.85);
        int h = (int) (height * 0.85);
        add(sum, weight, run(0, 0, w, h, false), 0, 0, w, h, 1);
        add(sum, weight, run(width - w, height - h, w, h, false), width - w, height - h, w, h, 1);
        float[] total = new float[width * height];
        for (int k = 0; k < KINDS; k++) {
            sum[k] = Planes.blur(divide(sum[k], weight), width, height, 2);
            for (int i = 0; i < total.length; i++) {
                total[i] += sum[k][i];
            }
        }
        for (int k = 0; k < KINDS; k++) {
            sum[k] = divide(sum[k], total);
        }
        return sum;
    }

    private static float[] divide(float[] a, float[] b) {
        float[] out = new float[a.length];
        for (int i = 0; i < a.length; i++) {
            out[i] = a[i] / b[i];
        }
        return out;
    }

    /** Adds one look; it fades out towards the edges it has inside the photo. */
    private void add(float[][] sum, float[] weight, float[] classes, int x, int y, int w, int h, float strength) {
        int size = SkinModels.SIZE;
        // Skin (body and face), hair, clothes, background, jewellery.
        int[][] kinds = {{2, 3}, {1}, {4}, {0}, {5}};
        float[] fade = new float[w * h];
        for (int row = 0; row < h; row++) {
            float fy = Math.min(y > 0 ? (row + 1) / (h * 0.12f) : 1, y + h < height ? (h - row) / (h * 0.12f) : 1);
            for (int col = 0; col < w; col++) {
                float fx = Math.min(x > 0 ? (col + 1) / (w * 0.12f) : 1, x + w < width ? (w - col) / (w * 0.12f) : 1);
                fade[row * w + col] = strength * Math.min(1, fy) * Math.min(1, fx);
                weight[(y + row) * width + x + col] += fade[row * w + col];
            }
        }
        for (int k = 0; k < KINDS; k++) {
            float[] small = new float[size * size];
            for (int source : kinds[k]) {
                for (int i = 0; i < small.length; i++) {
                    small[i] += classes[i * SkinModels.CLASSES + source];
                }
            }
            float[] large = Planes.enlarge(small, size, size, w, h);
            for (int row = 0; row < h; row++) {
                for (int col = 0; col < w; col++) {
                    sum[k][(y + row) * width + x + col] += large[row * w + col] * fade[row * w + col];
                }
            }
        }
    }

    // ---- The photo decides the edges ---------------------------------------------------------------------------

    private float[] refine(float[][] prior) {
        int n = width * height;
        float[] light = new float[n];
        float[] blue = new float[n];
        float[] red = new float[n];
        for (int i = 0; i < n; i++) {
            light[i] = 0.299f * rgb[0][i] + 0.587f * rgb[1][i] + 0.114f * rgb[2][i];
            blue[i] = (rgb[2][i] - light[i]) * 1.6f;
            red[i] = (rgb[0][i] - light[i]) * 1.6f;
        }
        float[][] colour = {light, blue, red};

        float[] best = Planes.filled(n, Float.NEGATIVE_INFINITY);
        float[][] fit = new float[KINDS][];
        Around skin = null;
        for (int k = 0; k < KINDS; k++) {
            Around around = around(colour, prior[k], k == JEWELLERY ? 6 : 1);
            if (k == SKIN) {
                skin = around;
            }
            fit[k] = new float[n];
            for (int i = 0; i < n; i++) {
                double score = 1.6 * Math.log(prior[k][i] + 2e-3);
                for (int c = 0; c < 3; c++) {
                    float d = colour[c][i] - around.mean[c][i];
                    score -= 0.5 * (d * d / around.variance[c][i] + Math.log(around.variance[c][i]));
                }
                fit[k][i] = (float) score;
                best[i] = Math.max(best[i], fit[k][i]);
            }
        }
        float[] mask = new float[n];
        for (int i = 0; i < n; i++) {
            double all = 0;
            for (int k = 0; k < KINDS; k++) {
                all += Math.exp(fit[k][i] - best[i]);
            }
            float byColour = (float) (Math.exp(fit[SKIN][i] - best[i]) / all);
            float sure = Planes.ramp(Math.abs(prior[SKIN][i] - 0.5f) * 2, 0.62f, 0.82f);
            mask[i] = sure * prior[SKIN][i] + (1 - sure) * byColour;
        }
        spareJewellery(mask, prior[JEWELLERY], colour, skin);

        // Skin only where the model saw some, in pieces it was sure of somewhere.
        float[] seen = Planes.blur(prior[SKIN], width, height, 2);
        for (int i = 0; i < n; i++) {
            mask[i] *= Planes.ramp(seen[i], 0.12f, 0.32f);
        }
        Planes.keepCertainPieces(mask, prior[SKIN], width, height, 0.3f, 0.88f);
        return followEdges(mask, light);
    }

    /** Mean and variance of the colours of one kind around each pixel. */
    private record Around(float[][] mean, float[][] variance) {
    }

    private Around around(float[][] colour, float[] prior, float spread) {
        int w = Math.max(1, width / REDUCE);
        int h = Math.max(1, height / REDUCE);
        float[] weight = Planes.shrink(prior, width, height, w, h);
        double total = 0;
        for (int i = 0; i < weight.length; i++) {
            weight[i] = Planes.ramp(weight[i], 0.7f, 0.95f);
            total += weight[i];
        }
        int near = Math.max(2, h / 45);
        // A close look, and a wide one that counts where there is nothing close by.
        float[] weights = mix(weight, w, h, near, 1e-4f);
        float[][] mean = new float[3][];
        float[][] variance = new float[3][];
        for (int c = 0; c < 3; c++) {
            float[] small = Planes.shrink(colour[c], width, height, w, h);
            double overall = 0;
            float[] first = new float[small.length];
            float[] second = new float[small.length];
            for (int i = 0; i < small.length; i++) {
                first[i] = small[i] * weight[i];
                second[i] = small[i] * first[i];
                overall += first[i];
            }
            overall /= Math.max(total, 1e-3);
            float[] m = divide(mix(first, w, h, near, (float) (overall * 1e-4)), weights);
            float[] v = divide(mix(second, w, h, near, (float) ((overall * overall + 0.02) * 1e-4)), weights);
            for (int i = 0; i < v.length; i++) {
                v[i] = Math.max(v[i] - m[i] * m[i], 0) + (c == 0 ? 0.0016f : 0.0004f) * spread;
            }
            mean[c] = Planes.enlarge(m, w, h, width, height);
            variance[c] = Planes.enlarge(v, w, h, width, height);
        }
        return new Around(mean, variance);
    }

    private static float[] mix(float[] in, int w, int h, int near, float base) {
        float[] close = Planes.blur(in, w, h, near);
        float[] wide = Planes.blur(in, w, h, near * 4);
        for (int i = 0; i < close.length; i++) {
            close[i] += 0.02f * wide[i] + base;
        }
        return close;
    }

    /** Near jewellery, whatever is not skin-coloured or is as busy as metal and stones is left alone. */
    private void spareJewellery(float[] mask, float[] jewellery, float[][] colour, Around skin) {
        int n = mask.length;
        float[] near = Planes.blur(Planes.dilate(jewellery, width, height, height / 110), width, height,
                Math.max(1, height / 160));
        float[] light = colour[0];
        int r = Math.max(1, height / 400);
        float[] squares = new float[n];
        for (int i = 0; i < n; i++) {
            squares[i] = light[i] * light[i];
        }
        float[] mean = Planes.blur(light, width, height, r);
        float[] busy = Planes.blur(squares, width, height, r);
        float[] foreign = new float[n];
        for (int i = 0; i < n; i++) {
            double texture = Math.sqrt(Math.max(busy[i] - mean[i] * mean[i], 0)) / Math.max(skin.mean[0][i], 0.2f);
            busy[i] = Planes.ramp((float) texture, 0.045f, 0.085f);
            float distance = 0;
            for (int c = 0; c < 3; c++) {
                float d = colour[c][i] - skin.mean[c][i];
                distance += d * d / (skin.variance[c][i] + (c == 0 ? 0.002f : 0.0002f));
            }
            foreign[i] = Planes.ramp(distance, 3.5f, 7.5f);
        }
        // The window of the texture reaches past the edge of the piece: taken back, so no rim of skin is left out.
        busy = Planes.erode(busy, width, height, 2 * r - 1);
        float[] rim = Planes.dilate(foreign, width, height, 1);
        for (int i = 0; i < n; i++) {
            float other = Math.max(rim[i] * 0.9f, Math.max(foreign[i], busy[i]));
            mask[i] *= (1 - Planes.ramp(near[i], 0.035f, 0.155f) * other) * (1 - Planes.ramp(jewellery[i], 0.36f, 0.76f));
        }
    }

    /** Guided filter: the mask takes the fine edges of the photo. */
    private float[] followEdges(float[] mask, float[] light) {
        int n = mask.length;
        int r = Math.max(1, height / 480);
        float[] both = new float[n];
        float[] squares = new float[n];
        for (int i = 0; i < n; i++) {
            both[i] = light[i] * mask[i];
            squares[i] = light[i] * light[i];
        }
        float[] meanLight = Planes.blur(light, width, height, r);
        float[] meanMask = Planes.blur(mask, width, height, r);
        both = Planes.blur(both, width, height, r);
        squares = Planes.blur(squares, width, height, r);
        float[] slope = new float[n];
        float[] offset = new float[n];
        for (int i = 0; i < n; i++) {
            slope[i] = (both[i] - meanLight[i] * meanMask[i])
                    / (Math.max(squares[i] - meanLight[i] * meanLight[i], 0) + 2e-4f);
            offset[i] = meanMask[i] - slope[i] * meanLight[i];
        }
        slope = Planes.blur(slope, width, height, r);
        offset = Planes.blur(offset, width, height, r);
        float[] out = new float[n];
        for (int i = 0; i < n; i++) {
            out[i] = Planes.ramp(slope[i] * light[i] + offset[i], 0.08f, 0.92f);
        }
        return out;
    }

    // ---- Eyes, lips and teeth ----------------------------------------------------------------------------------

    /** 1 on the eyes and the mouth; all 0 without a face (a hand); null when there is a face but not its features. */
    private float[] features(float[] classes) throws IOException {
        int size = SkinModels.SIZE;
        int minX = size;
        int minY = size;
        int maxX = 0;
        int maxY = 0;
        int count = 0;
        for (int i = 0; i < size * size; i++) {
            if (classes[i * SkinModels.CLASSES + 3] > 0.5f) {
                count++;
                minX = Math.min(minX, i % size);
                maxX = Math.max(maxX, i % size);
                minY = Math.min(minY, i / size);
                maxY = Math.max(maxY, i / size);
            }
        }
        if (count < FACE_SHARE * size * size) {
            return new float[width * height];
        }
        double cx = (minX + maxX + 1) / 2.0 * width / size;
        double cy = (minY + maxY + 1) / 2.0 * height / size;
        double side = Math.max((maxX - minX) * (double) width / size, (maxY - minY) * (double) height / size) * 1.5;
        double roll = 0;
        double[] points = null;
        float present = 0;
        // The crop is taken again from the points it gave: that is how the model is meant to be used.
        for (int pass = 0; pass < 3; pass++) {
            double cos = Math.cos(roll) * side / size;
            double sin = Math.sin(roll) * side / size;
            float[] input = new float[size * size * 3];
            for (int y = 0; y < size; y++) {
                for (int x = 0; x < size; x++) {
                    float px = (float) (cx + (x - size / 2.0) * cos - (y - size / 2.0) * sin);
                    float py = (float) (cy + (x - size / 2.0) * sin + (y - size / 2.0) * cos);
                    for (int c = 0; c < 3; c++) {
                        input[(y * size + x) * 3 + c] = Planes.sample(rgb[c], width, height, px, py);
                    }
                }
            }
            SkinModels.Face face = models.face(input);
            present = face.present();
            points = new double[face.points().length];
            double x0 = Double.MAX_VALUE;
            double y0 = Double.MAX_VALUE;
            double x1 = -Double.MAX_VALUE;
            double y1 = -Double.MAX_VALUE;
            for (int i = 0; i < points.length; i += 2) {
                double x = face.points()[i] - size / 2.0;
                double y = face.points()[i + 1] - size / 2.0;
                points[i] = cx + x * cos - y * sin;
                points[i + 1] = cy + x * sin + y * cos;
                x0 = Math.min(x0, points[i]);
                x1 = Math.max(x1, points[i]);
                y0 = Math.min(y0, points[i + 1]);
                y1 = Math.max(y1, points[i + 1]);
            }
            cx = (x0 + x1) / 2;
            cy = (y0 + y1) / 2;
            side = Math.max(x1 - x0, y1 - y0) * 1.5;
            roll = Math.atan2(points[2 * LEFT_CORNER + 1] - points[2 * RIGHT_CORNER + 1],
                    points[2 * LEFT_CORNER] - points[2 * RIGHT_CORNER]);
        }
        if (present < 0.5f) {
            return null;
        }
        return draw(points);
    }

    private float[] draw(double[] points) {
        BufferedImage canvas = new BufferedImage(width, height, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = canvas.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setColor(Color.WHITE);
        for (int[] outline : new int[][] {LIPS, RIGHT_EYE, LEFT_EYE}) {
            Path2D path = new Path2D.Double();
            for (int i = 0; i < outline.length; i++) {
                double x = points[2 * outline[i]] + 0.5;
                double y = points[2 * outline[i] + 1] + 0.5;
                if (i == 0) {
                    path.moveTo(x, y);
                } else {
                    path.lineTo(x, y);
                }
            }
            path.closePath();
            g.fill(path);
        }
        g.dispose();
        byte[] grey = ((DataBufferByte) canvas.getRaster().getDataBuffer()).getData();
        float[] out = new float[grey.length];
        for (int i = 0; i < grey.length; i++) {
            out[i] = (grey[i] & 0xFF) / 255f;
        }
        double eyes = Math.hypot(points[2 * LEFT_CORNER] - points[2 * RIGHT_CORNER],
                points[2 * LEFT_CORNER + 1] - points[2 * RIGHT_CORNER + 1]);
        return Planes.blur(out, width, height, Math.max(1, (int) (eyes * 0.008)));
    }

    /** Alpha, not grey: image optimizers keep the alpha channel without loss. */
    private static byte[] png(float[] mask, int width, int height) throws IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        int[] pixels = new int[mask.length];
        for (int i = 0; i < mask.length; i++) {
            pixels[i] = Math.round(Math.clamp(mask[i], 0f, 1f) * 255) << 24;
        }
        image.setRGB(0, 0, width, height, pixels, 0, width);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }
}
