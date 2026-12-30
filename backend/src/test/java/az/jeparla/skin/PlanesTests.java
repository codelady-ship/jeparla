package az.jeparla.skin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import org.junit.jupiter.api.Test;

class PlanesTests {

    private static final int W = 12;
    private static final int H = 9;

    private static float[] dot(int x, int y) {
        float[] plane = new float[W * H];
        plane[y * W + x] = 1;
        return plane;
    }

    private static float sum(float[] plane) {
        float sum = 0;
        for (float v : plane) {
            sum += v;
        }
        return sum;
    }

    @Test
    void shrinkAveragesTheAreaAndEnlargeKeepsAnEvenColour() {
        float[] plane = {0, 1, 0, 1, 1, 0, 1, 0};
        assertThat(Planes.shrink(plane, 4, 2, 2, 1)).containsExactly(0.5f, 0.5f);
        assertThat(Planes.enlarge(Planes.filled(4, 0.25f), 2, 2, 5, 7)).containsOnly(0.25f);
        // Pixel centres are aligned: half way between two pixels is their mean.
        assertThat(Planes.enlarge(new float[] {0, 1}, 2, 1, 4, 1)).containsExactly(0, 0.25f, 0.75f, 1);
    }

    @Test
    void blurSpreadsAPointEvenlyAndKeepsAnEvenPlane() {
        float[] blurred = Planes.blur(dot(6, 4), W, H, 1);
        assertThat(sum(blurred)).isCloseTo(1, within(1e-4f));
        assertThat(blurred[4 * W + 5]).isEqualTo(blurred[4 * W + 7], within(1e-6f)).isLessThan(blurred[4 * W + 6]);
        for (float v : Planes.blur(Planes.filled(W * H, 0.7f), W, H, 20)) {
            assertThat(v).isCloseTo(0.7f, within(1e-4f));
        }
    }

    @Test
    void dilateGrowsAndErodeTakesItBack() {
        float[] grown = Planes.dilate(dot(6, 4), W, H, 2);
        assertThat(sum(grown)).isEqualTo(25);
        assertThat(Planes.erode(grown, W, H, 2)).containsExactly(dot(6, 4));
    }

    @Test
    void piecesTheModelWasNeverSureOfAreCleared() {
        float[] mask = new float[W * H];
        float[] certainty = new float[W * H];
        mask[W + 1] = mask[W + 2] = mask[2 * W + 3] = 1;
        certainty[2 * W + 3] = 0.95f;
        mask[6 * W + 9] = mask[6 * W + 10] = 1;
        certainty[6 * W + 9] = 0.6f;

        Planes.keepCertainPieces(mask, certainty, W, H, 0.3f, 0.88f);

        assertThat(mask[W + 1]).as("touches a sure pixel, also diagonally").isEqualTo(1);
        assertThat(mask[6 * W + 9]).isZero();
        assertThat(mask[6 * W + 10]).isZero();
    }
}
