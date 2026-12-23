package az.jeparla.clip;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Which photo a product clip shows when: plain red, green and blue photos. */
class ProductClipTests {

    private static final int W = 400;
    private static final int H = 500;

    private static ProductClip clip(Color... colours) {
        List<ClipRenderer> photos = new ArrayList<>();
        for (Color colour : colours) {
            BufferedImage image = new BufferedImage(W, H, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = image.createGraphics();
            g.setColor(colour);
            g.fillRect(0, 0, W, H);
            g.dispose();
            photos.add(new ClipRenderer(image, new ClipRenderer.Plane(W, H, new float[W * H])));
        }
        return new ProductClip(photos);
    }

    /** The colour in the middle of the picture at {@code second}. */
    private static int[] at(ProductClip clip, double second) {
        byte[] out = new byte[ClipRenderer.WIDTH * ClipRenderer.HEIGHT * 3];
        clip.frame((int) Math.round(second * ClipRenderer.FPS), out, new byte[out.length]);
        int i = (ClipRenderer.HEIGHT / 2 * ClipRenderer.WIDTH + ClipRenderer.WIDTH / 2) * 3;
        return new int[] {out[i] & 0xFF, out[i + 1] & 0xFF, out[i + 2] & 0xFF};
    }

    @Test
    void threePhotosTakeFiveSecondsEach() {
        ProductClip clip = clip(Color.RED, Color.GREEN, Color.BLUE);

        assertThat(at(clip, 0)[0]).isGreaterThan(240);
        assertThat(at(clip, 4.9)[0]).isGreaterThan(240);
        assertThat(at(clip, 5.6)[1]).isGreaterThan(240);
        assertThat(at(clip, 9.9)[1]).isGreaterThan(240);
        assertThat(at(clip, 10.6)[2]).isGreaterThan(240);
        assertThat(at(clip, 14.9)[2]).isGreaterThan(240);
    }

    @Test
    void photosMeltIntoEachOther() {
        int[] middle = at(clip(Color.RED, Color.GREEN, Color.BLUE), 5 + 7 / 30.0);

        assertThat(middle[0]).isCloseTo(136, within(12));
        assertThat(middle[1]).isCloseTo(119, within(12));
    }

    @Test
    void fewerPhotosShareTheFifteenSeconds() {
        ProductClip two = clip(Color.RED, Color.GREEN);
        assertThat(at(two, 7.4)[0]).isGreaterThan(240);
        assertThat(at(two, 8.1)[1]).isGreaterThan(240);
        assertThat(at(clip(Color.RED), 14.9)[0]).isGreaterThan(240);
    }
}
