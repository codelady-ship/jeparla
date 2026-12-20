package az.jeparla.clip;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import org.junit.jupiter.api.Test;

/** The virtual camera on a drawn "item": a near red disc with a pattern on a far cream background. */
class ClipRendererTests {

    private static final int W = 400;
    private static final int H = 500;

    private static BufferedImage photo(int width, int height, int centreX, int centreY) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(new Color(247, 243, 234));
        g.fillRect(0, 0, width, height);
        g.setColor(new Color(170, 30, 30));
        g.fillOval(centreX - 80, centreY - 80, 160, 160);
        g.setColor(new Color(90, 10, 10));
        for (int i = -60; i <= 60; i += 20) {
            g.drawLine(centreX + i, centreY - 45, centreX + i, centreY + 45);
        }
        g.dispose();
        return image;
    }

    private static ClipRenderer renderer() {
        float[] depth = new float[W * H];
        for (int i = 0; i < depth.length; i++) {
            depth[i] = Math.hypot(i % W - 200, i / W - 250) < 80 ? 1 : 0;
        }
        return new ClipRenderer(photo(W, H, 200, 250), new ClipRenderer.Plane(W, H, depth));
    }

    private static int red(byte[] frame) {
        int count = 0;
        for (int i = 0; i < frame.length; i += 3) {
            if ((frame[i] & 0xFF) > (frame[i + 1] & 0xFF) + 60) {
                count++;
            }
        }
        return count;
    }

    private static byte[] frame(ClipRenderer renderer, int n) {
        byte[] out = new byte[ClipRenderer.WIDTH * ClipRenderer.HEIGHT * 3];
        renderer.frame(n, out);
        return out;
    }

    @Test
    void movesInPassesCloseAndPullsBack() {
        ClipRenderer renderer = renderer();
        int start = red(frame(renderer, 0));
        int close = red(frame(renderer, 8 * ClipRenderer.FPS));
        int end = red(frame(renderer, ClipRenderer.FRAMES - 1));

        // A 400 px photo gets the calm close shot (1.45x), so the item covers about 1.7 times the area.
        assertThat((double) close / start).isBetween(1.5, 2.0);
        assertThat((double) end).isCloseTo(start, within(start * 0.15));
    }

    @Test
    void movesSlowlyWithoutJumps() {
        ClipRenderer renderer = renderer();
        // Also across both transitions (5.4-6.2 s and 10-10.8 s).
        for (int n : new int[] {0, 90, 161, 175, 187, 240, 299, 312, 325, 448}) {
            byte[] a = frame(renderer, n);
            byte[] b = frame(renderer, n + 1);
            long difference = 0;
            for (int i = 0; i < a.length; i++) {
                difference += Math.abs((a[i] & 0xFF) - (b[i] & 0xFF));
            }
            assertThat((double) difference / a.length).as("frame %s", n).isBetween(0.001, 6.0);
        }
    }

    @Test
    void theBackgroundKeepsItsColour() {
        byte[] frame = frame(renderer(), 0);
        int i = (60 * ClipRenderer.WIDTH + ClipRenderer.WIDTH / 2) * 3;
        assertThat(frame[i] & 0xFF).isCloseTo(247, within(8));
        assertThat(frame[i + 1] & 0xFF).isCloseTo(243, within(8));
        assertThat(frame[i + 2] & 0xFF).isCloseTo(234, within(8));
    }

    @Test
    void cropKeepsAnItemAtTheSideOfAWidePhoto() {
        BufferedImage crop = ClipRenderer.crop(photo(1200, 500, 1000, 250));

        assertThat(crop.getWidth()).isEqualTo(400);
        assertThat(crop.getHeight()).isEqualTo(500);
        // The disc spans x 920 to 1080: both edges are in the crop.
        int red = 0;
        for (int x = 0; x < 400; x++) {
            if ((crop.getRGB(x, 250) & 0xFF) < 60) {
                red++;
            }
        }
        assertThat(red).isBetween(155, 165);
    }

    @Test
    void cropLeavesAFourByFivePhotoAlone() {
        BufferedImage photo = photo(W, H, 200, 250);
        assertThat(ClipRenderer.crop(photo)).isSameAs(photo);
    }
}
