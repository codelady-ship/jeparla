package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.common.onnx.ImageDecoder;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

/** The sharpness limit (#398) on the demo catalog photos, on blurred copies of them and on plain drawn items. */
class PhotoSharpnessTests {

    private static final Path DEMO = Path.of("../frontend/public/demo");

    private static List<Path> demoPhotos() throws IOException {
        try (Stream<Path> files = Files.walk(DEMO)) {
            return files.filter(file -> file.toString().matches(".*\\.(jpg|webp)")).sorted().toList();
        }
    }

    private static BufferedImage read(Path file) throws IOException {
        return ImageDecoder.decodeReduced(Files.readAllBytes(file), PhotoSharpness.SIDE);
    }

    /** Weighted mean along a row (dx 1) or a column (dy 1), edge pixels repeated. */
    private static BufferedImage blur(BufferedImage in, double[] weights, int dx, int dy) {
        int w = in.getWidth();
        int h = in.getHeight();
        int[] from = in.getRGB(0, 0, w, h, null, 0, w);
        int[] to = new int[w * h];
        double total = 0;
        for (double weight : weights) {
            total += weight;
        }
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                double r = 0;
                double g = 0;
                double b = 0;
                for (int i = 0; i < weights.length; i++) {
                    int off = i - weights.length / 2;
                    int rgb = from[Math.clamp(y + off * dy, 0, h - 1) * w + Math.clamp(x + off * dx, 0, w - 1)];
                    r += weights[i] * (rgb >> 16 & 0xFF);
                    g += weights[i] * (rgb >> 8 & 0xFF);
                    b += weights[i] * (rgb & 0xFF);
                }
                to[y * w + x] = (int) (r / total + 0.5) << 16 | (int) (g / total + 0.5) << 8 | (int) (b / total + 0.5);
            }
        }
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        out.setRGB(0, 0, w, h, to, 0, w);
        return out;
    }

    private static BufferedImage outOfFocus(BufferedImage in, double sigma) {
        int radius = (int) Math.ceil(3 * sigma);
        double[] weights = new double[2 * radius + 1];
        for (int i = -radius; i <= radius; i++) {
            weights[i + radius] = Math.exp(-i * i / (2 * sigma * sigma));
        }
        return blur(blur(in, weights, 1, 0), weights, 0, 1);
    }

    private static BufferedImage shaken(BufferedImage in, int pixels) {
        double[] weights = new double[pixels];
        java.util.Arrays.fill(weights, 1);
        return blur(in, weights, 1, 0);
    }

    /** A smooth polished band with no stones or texture on a plain background. */
    private static BufferedImage plainRing(int background, int dark, int bright) {
        BufferedImage image = new BufferedImage(800, 1000, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setColor(new Color(background, background, background));
        g.fillRect(0, 0, 800, 1000);
        g.setStroke(new BasicStroke(46));
        g.setPaint(new GradientPaint(200, 300, new Color(bright, bright, bright), 600, 700,
                new Color(dark, dark, dark)));
        g.drawOval(220, 320, 360, 360);
        g.dispose();
        return image;
    }

    private static byte[] encode(BufferedImage image, String format) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, format, out);
        return out.toByteArray();
    }

    @Test
    void everyDemoPhotoPassesWithRoomToSpare() throws IOException {
        List<Path> photos = demoPhotos();
        assertThat(photos).hasSizeGreaterThan(20);
        for (Path photo : photos) {
            assertThat(PhotoSharpness.of(read(photo))).as(photo.toString()).isGreaterThan(1.1);
        }
    }

    @Test
    void clearlyBlurredCopiesAreRefused() throws IOException {
        for (String name : List.of("ring-gold-1.jpg", "ring-silver-1.jpg", "earrings-gold-1.jpg",
                "necklace-silver-2.jpg")) {
            BufferedImage photo = read(DEMO.resolve(name));
            assertThat(PhotoSharpness.of(outOfFocus(photo, 6))).as(name + " out of focus").isLessThan(1);
            assertThat(PhotoSharpness.of(shaken(photo, 25))).as(name + " shaken").isLessThan(1);
        }
    }

    @Test
    void aSharpItemBeforeASoftBackgroundPasses() throws IOException {
        BufferedImage photo = read(DEMO.resolve("ring-silver-1.jpg"));
        BufferedImage soft = outOfFocus(photo, 8);
        int w = photo.getWidth();
        int h = photo.getHeight();
        // Only the middle of the photo is in focus.
        soft.createGraphics().drawImage(photo.getSubimage(w / 4, h / 4, w / 2, h / 2), w / 4, h / 4, null);
        assertThat(PhotoSharpness.of(soft)).isGreaterThan(1);
    }

    @Test
    void aPlainPolishedRingPassesAlsoSilverOnWhiteAndIsRefusedWhenBlurred() {
        assertThat(PhotoSharpness.of(plainRing(245, 120, 200))).isGreaterThan(1.2);
        assertThat(PhotoSharpness.of(plainRing(240, 205, 228))).isGreaterThan(1.2);
        assertThat(PhotoSharpness.of(outOfFocus(plainRing(245, 120, 200), 6))).isLessThan(1);
        // Nothing to judge by: the photo passes.
        assertThat(PhotoSharpness.of(new BufferedImage(800, 1000, BufferedImage.TYPE_INT_RGB))).isGreaterThan(1);
    }

    @Test
    void sizeIsJudgedBeforeSharpnessAndAnUnreadableFilePasses() throws IOException {
        BufferedImage ring = plainRing(245, 120, 200);
        assertThat(PhotoQuality.judge(encode(ring, "png"))).isEqualTo(PhotoQuality.Verdict.OK);
        assertThat(PhotoQuality.judge(encode(outOfFocus(ring, 8), "jpeg"))).isEqualTo(PhotoQuality.Verdict.BLURRY);
        assertThat(PhotoQuality.judge(encode(ImageDecoder.resize(ring, 599, 599), "png")))
                .isEqualTo(PhotoQuality.Verdict.TOO_SMALL);
        assertThat(PhotoQuality.judge(encode(ImageDecoder.resize(ring, 900, 299), "png")))
                .isEqualTo(PhotoQuality.Verdict.TOO_SMALL);
        byte[] cut = java.util.Arrays.copyOf(encode(ring, "png"), 200);
        assertThat(PhotoQuality.judge(cut)).isEqualTo(PhotoQuality.Verdict.OK);
        assertThat(PhotoQuality.judge(new byte[0])).isEqualTo(PhotoQuality.Verdict.OK);
    }
}
