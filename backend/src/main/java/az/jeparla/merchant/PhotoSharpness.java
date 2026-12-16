package az.jeparla.merchant;

import az.jeparla.common.onnx.ImageDecoder;
import java.awt.image.BufferedImage;

/**
 * How sharp the sharpest parts of a photo are (#398). Not "how much detail it has": a smooth polished ring on a plain
 * background has almost none and is still sharp, because its outline is.
 *
 * <p>The photo is brought to about the size the catalog shows ({@value #SIDE} px). Short lines of
 * {@value #LINE} px are laid over it in four directions. A line that crosses an edge gives
 * {@code steepest step / whole change}: about 0.5 for a crisp edge, 0.4 divided by the blur radius for a soft one,
 * whatever the contrast. Of each direction only the {@value #BEST}th best line counts, so a soft background does not
 * matter. The weakest direction decides: a shaken phone blurs the edges across its movement and leaves the others
 * crisp.
 *
 * <p>Two looks at the photo, the better one counts. The first takes only clear edges. The second also takes faint
 * ones (a silver ring on white next to a dark soft shadow) but asks for more, because fine texture that went soft
 * looks like faint steep edges.
 */
final class PhotoSharpness {

    /** Longest side the photo is measured at. Smaller photos are not enlarged. */
    static final int SIDE = 960;
    /** Pixels of one line; longer than a soft edge is wide. */
    private static final int LINE = 24;
    private static final int DIAGONAL_LINE = 17;
    /** Lines that must be at least this sharp: 30 px of edge, as each edge pixel is crossed by two lines. */
    private static final int BEST = 60;
    /** A clear edge changes the brightness by this part of the photo's own range; a faint one by that. */
    private static final double CLEAR_CHANGE = 0.20;
    private static final double FAINT_CHANGE = 0.12;
    /** Steepness asked for; {@code PhotoSharpnessTests} repeats the measurement behind the numbers. */
    private static final double CLEAR_LIMIT = 0.24;
    private static final double FAINT_LIMIT = 0.32;
    /** The least change in grey levels, above JPEG noise; a photo with a range under 20 is not judged. */
    private static final int MIN_CHANGE_LEVELS = 10;
    private static final int MIN_RANGE = 20;
    private static final int STEPS = 1000;

    private PhotoSharpness() {
    }

    /**
     * The sharpness as a multiple of what is asked for: under 1 is blurry. {@link Double#POSITIVE_INFINITY} when the
     * photo has no edge to judge by.
     */
    static double of(BufferedImage photo) {
        Grey grey = smooth(reduce(photo));
        int range = grey.range();
        if (range < MIN_RANGE) {
            return Double.POSITIVE_INFINITY;
        }
        return Math.max(weakest(grey, CLEAR_CHANGE * range) / CLEAR_LIMIT,
                weakest(grey, FAINT_CHANGE * range) / FAINT_LIMIT);
    }

    private static double weakest(Grey grey, double minChange) {
        float change = (float) Math.max(MIN_CHANGE_LEVELS, minChange);
        double score = Double.POSITIVE_INFINITY;
        for (int[] direction : new int[][] {{1, 0}, {0, 1}, {1, 1}, {1, -1}}) {
            score = Math.min(score, along(grey, direction[0], direction[1], change));
        }
        return score;
    }

    /** The {@value #BEST}th best line in one direction; infinite when too few lines cross an edge. */
    private static double along(Grey grey, int dx, int dy, float minChange) {
        boolean diagonal = dx != 0 && dy != 0;
        int length = diagonal ? DIAGONAL_LINE : LINE;
        double stepLength = diagonal ? Math.sqrt(2) : 1;
        // Along the line the next one starts half a line further; across it every row (every third for a diagonal).
        int stepX = diagonal ? 3 : dx == 1 ? LINE / 2 : 1;
        int stepY = diagonal ? 3 : dy == 1 ? LINE / 2 : 1;
        int[] histogram = new int[STEPS + 1];
        int lines = 0;
        // The outermost pixels were not smoothed.
        for (int y0 = 1; y0 < grey.height - 1; y0 += stepY) {
            int y1 = y0 + dy * (length - 1);
            if (y1 < 1 || y1 >= grey.height - 1) {
                continue;
            }
            for (int x0 = 1; x0 + dx * (length - 1) < grey.width - 1; x0 += stepX) {
                int at = y0 * grey.width + x0;
                int next = dy * grey.width + dx;
                float previous = grey.luma[at];
                float min = previous;
                float max = previous;
                float steepest = 0;
                for (int i = 1; i < length; i++) {
                    float value = grey.luma[at + i * next];
                    min = Math.min(min, value);
                    max = Math.max(max, value);
                    steepest = Math.max(steepest, Math.abs(value - previous));
                    previous = value;
                }
                if (max - min >= minChange) {
                    lines++;
                    histogram[(int) (STEPS * steepest / stepLength / (max - min))]++;
                }
            }
        }
        if (lines < BEST) {
            return Double.POSITIVE_INFINITY;
        }
        int better = 0;
        int i = STEPS;
        while ((better += histogram[i]) < BEST) {
            i--;
        }
        return i / (double) STEPS;
    }

    private record Grey(int width, int height, float[] luma) {

        /** Grey levels between the darkest and the brightest half percent of the photo. */
        int range() {
            int[] histogram = new int[256];
            for (float value : luma) {
                histogram[Math.clamp((int) value, 0, 255)]++;
            }
            int cut = luma.length / 200;
            int low = 0;
            int high = 255;
            for (int n = histogram[0]; n <= cut && low < 255; n += histogram[low]) {
                low++;
            }
            for (int n = histogram[255]; n <= cut && high > 0; n += histogram[high]) {
                high--;
            }
            return Math.max(0, high - low);
        }
    }

    /** Grey copy with the longest side at most {@link #SIDE}. */
    private static Grey reduce(BufferedImage photo) {
        BufferedImage small = photo;
        int longest = Math.max(photo.getWidth(), photo.getHeight());
        if (longest > SIDE) {
            // Evenly spaced samples: averaging whole pixels of 1000 px into 960 would fake steps in a soft edge.
            small = ImageDecoder.resize(photo, Math.max(1, Math.round(photo.getWidth() * (float) SIDE / longest)),
                    Math.max(1, Math.round(photo.getHeight() * (float) SIDE / longest)));
        }
        int width = small.getWidth();
        int height = small.getHeight();
        float[] luma = new float[width * height];
        int[] row = new int[width];
        for (int y = 0; y < height; y++) {
            small.getRGB(0, y, width, 1, row, 0, width);
            for (int x = 0; x < width; x++) {
                int rgb = row[x];
                luma[y * width + x] = 0.299f * (rgb >> 16 & 0xFF) + 0.587f * (rgb >> 8 & 0xFF) + 0.114f * (rgb & 0xFF);
            }
        }
        return new Grey(width, height, luma);
    }

    /** A light 3 x 3 smoothing against sensor noise; the outermost pixels stay as they are. */
    private static Grey smooth(Grey grey) {
        int w = grey.width;
        float[] in = grey.luma;
        float[] out = in.clone();
        for (int y = 1; y < grey.height - 1; y++) {
            for (int x = 1; x < w - 1; x++) {
                int i = y * w + x;
                out[i] = (4 * in[i] + 2 * (in[i - 1] + in[i + 1] + in[i - w] + in[i + w])
                        + in[i - w - 1] + in[i - w + 1] + in[i + w - 1] + in[i + w + 1]) / 16;
            }
        }
        return new Grey(w, grey.height, out);
    }
}
