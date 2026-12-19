package az.jeparla.common.onnx;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.jeparla.common.onnx.ImageDecoder.JpegScans;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import org.junit.jupiter.api.Test;

class ImageDecoderTests {

    /** A 40 x 20 image: left half red, right half blue. */
    private static BufferedImage sample() {
        BufferedImage image = new BufferedImage(40, 20, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < 20; y++) {
            for (int x = 0; x < 40; x++) {
                image.setRGB(x, y, x < 20 ? 0xFF0000 : 0x0000FF);
            }
        }
        return image;
    }

    private static byte[] encode(BufferedImage image, String format) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, format, out);
        return out.toByteArray();
    }

    /** The JPEG with an APP1 Exif segment (big-endian TIFF, one IFD entry: orientation) after the start marker. */
    private static byte[] withOrientation(byte[] jpeg, int orientation) {
        byte[] tiff = {
            'M', 'M', 0, 42, 0, 0, 0, 8,
            0, 1,
            0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, (byte) orientation, 0, 0,
            0, 0, 0, 0,
        };
        int length = 2 + 6 + tiff.length;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, 2);
        out.write(0xFF);
        out.write(0xE1);
        out.write(length >> 8);
        out.write(length & 0xFF);
        out.writeBytes(new byte[] {'E', 'x', 'i', 'f', 0, 0});
        out.writeBytes(tiff);
        out.write(jpeg, 2, jpeg.length - 2);
        return out.toByteArray();
    }

    @Test
    void aReducedCopySkipsPixelsAndKeepsTransparencyWhite() throws IOException {
        BufferedImage photo = new BufferedImage(4100, 3000, BufferedImage.TYPE_INT_ARGB);
        BufferedImage reduced = ImageDecoder.decodeReduced(encode(photo, "png"), 1000);
        // 4100 px need every third pixel to stay within 2 x 1000.
        assertThat(reduced.getWidth()).isEqualTo(1367);
        assertThat(reduced.getHeight()).isEqualTo(1000);
        assertThat(reduced.getRGB(5, 5)).isEqualTo(0xFFFFFFFF);
        assertThat(ImageDecoder.decodeReduced(encode(sample(), "jpeg"), 1000).getWidth()).isEqualTo(40);
        assertThat(JpegScans.of(encode(sample(), "jpeg"))).isEqualTo(new JpegScans(1, false));
        assertThat(JpegScans.of(encode(sample(), "png"))).isEqualTo(new JpegScans(0, false));
    }

    /** A plain picture with one colour component per scan; every block is two zero bits. */
    private static byte[] jpeg(int frameMarker, int width, int height, int scans, boolean strayByte) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xD8});
        int[] quantization = new int[65];
        Arrays.fill(quantization, 1, 65, 1);
        segment(out, 0xDB, quantization);
        if (strayByte) {
            out.write(0);
        }
        segment(out, frameMarker, 8, height >> 8, height & 0xFF, width >> 8, width & 0xFF, 3, 1, 0x11, 0, 2, 0x11, 0,
                3, 0x11, 0);
        for (int table : new int[] {0x00, 0x10}) {
            int[] oneCode = new int[18];
            oneCode[0] = table;
            oneCode[1] = 1;
            segment(out, 0xC4, oneCode);
        }
        int blocks = Math.ceilDiv(width, 8) * Math.ceilDiv(height, 8);
        for (int i = 0; i < scans; i++) {
            segment(out, 0xDA, 1, i % 3 + 1, 0, 0, 63, 0);
            out.writeBytes(new byte[blocks / 4 + 1]);
        }
        out.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xD9});
        return out.toByteArray();
    }

    private static void segment(ByteArrayOutputStream out, int marker, int... body) {
        out.write(0xFF);
        out.write(marker);
        out.write((body.length + 2) >> 8);
        out.write(body.length + 2);
        for (int value : body) {
            out.write(value);
        }
    }

    @Test
    void refusesALargeJpegTheDecoderWouldKeepWholeInMemory() throws IOException {
        assertThat(ImageDecoder.decodeReduced(jpeg(0xC0, 160, 80, 3, false), 1000).getWidth()).isEqualTo(160);
        assertThatThrownBy(() -> ImageDecoder.decodeReduced(jpeg(0xC0, 4100, 4000, 3, false), 1000))
                .isInstanceOf(IOException.class).hasMessageContaining("too large to measure");
        assertThat(JpegScans.of(jpeg(0xC2, 160, 80, 1, true)).wholeInMemory()).isTrue();
    }

    @Test
    void refusesAJpegWithTooManyScans() throws IOException {
        byte[] many = jpeg(0xC0, 160, 80, ImageDecoder.MAX_SCANS + 1, true);
        assertThatThrownBy(() -> ImageDecoder.decode(many)).isInstanceOf(IOException.class)
                .hasMessageContaining("too many scans");
        assertThatThrownBy(() -> ImageDecoder.decodeReduced(many, 1000)).isInstanceOf(IOException.class)
                .hasMessageContaining("too many scans");
    }

    @Test
    void readsANormalProgressiveJpeg() throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ImageWriteParam param = writer.getDefaultWriteParam();
        param.setProgressiveMode(ImageWriteParam.MODE_DEFAULT);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ImageOutputStream stream = ImageIO.createImageOutputStream(out)) {
            writer.setOutput(stream);
            writer.write(null, new IIOImage(sample(), null, null), param);
        } finally {
            writer.dispose();
        }

        JpegScans scans = JpegScans.of(out.toByteArray());

        assertThat(scans.wholeInMemory()).isTrue();
        assertThat(scans.count()).isBetween(2, ImageDecoder.MAX_SCANS);
        assertThat(ImageDecoder.decode(out.toByteArray()).getWidth()).isEqualTo(40);
    }

    @Test
    void decodesPngAndJpeg() throws IOException {
        assertThat(ImageDecoder.decode(encode(sample(), "png")).getWidth()).isEqualTo(40);
        BufferedImage jpeg = ImageDecoder.decode(encode(sample(), "jpeg"));
        assertThat(jpeg.getType()).isEqualTo(BufferedImage.TYPE_INT_RGB);
        assertThat(jpeg.getHeight()).isEqualTo(20);
    }

    @Test
    void appliesTheExifOrientation() throws IOException {
        byte[] jpeg = withOrientation(encode(sample(), "jpeg"), 6);
        assertThat(ImageDecoder.exifOrientation(jpeg)).isEqualTo(6);

        BufferedImage upright = ImageDecoder.decode(jpeg);

        // Turned 90 degrees clockwise: the red left half is now on top.
        assertThat(upright.getWidth()).isEqualTo(20);
        assertThat(upright.getHeight()).isEqualTo(40);
        assertThat((upright.getRGB(10, 5) >> 16) & 0xFF).isGreaterThan(200);
        assertThat(upright.getRGB(10, 35) & 0xFF).isGreaterThan(200);
    }

    @Test
    void everyOrientationKeepsAllPixels() {
        for (int orientation = 1; orientation <= 8; orientation++) {
            BufferedImage turned = ImageDecoder.orient(sample(), orientation);
            int red = 0;
            for (int y = 0; y < turned.getHeight(); y++) {
                for (int x = 0; x < turned.getWidth(); x++) {
                    red += ((turned.getRGB(x, y) >> 16) & 0xFF) > 200 ? 1 : 0;
                }
            }
            assertThat(red).as("orientation %d", orientation).isEqualTo(400);
        }
    }

    @Test
    void refusesWhatIsNotAnImage() {
        assertThatThrownBy(() -> ImageDecoder.decode("not an image".getBytes())).isInstanceOf(IOException.class);
        assertThat(ImageDecoder.exifOrientation(new byte[] {1, 2, 3})).isEqualTo(1);
    }
}
