package az.jeparla.common.onnx;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Iterator;
import java.util.Locale;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;

/**
 * Decodes a product photo for a local model (#119, #163): JPEG, PNG or WebP (TwelveMonkeys plug-in) into an
 * opaque RGB image, with the JPEG EXIF orientation applied (a phone photo is stored sideways and turned by a
 * flag) and transparency flattened onto white. Too large images are refused before their pixels are allocated.
 */
public final class ImageDecoder {

    /** Pixel limit of a decoded photo (6000 x 6000, the upload limit). */
    public static final long MAX_PIXELS = 36_000_000L;

    static {
        // In the Spring Boot jar the WebP reader is in a nested jar: register it explicitly.
        ImageIO.scanForPlugins();
    }

    /**
     * Pixel limit of {@link #decodeReduced} for a format whose decoder holds the whole picture whatever size is asked
     * for: WebP and a JPEG in several scans. Enough for a 12-megapixel phone photo.
     */
    static final long MAX_WHOLE_PIXELS = 16_000_000L;

    /**
     * Most scans of a JPEG. The decoder goes over the whole picture once per scan, and a scan can be a few bytes long, so
     * a small file could keep a thread busy for hours. Encoders write about 10, at most 18.
     */
    static final int MAX_SCANS = 20;

    private ImageDecoder() {
    }

    /** The photo as {@link BufferedImage#TYPE_INT_RGB}, upright. */
    public static BufferedImage decode(byte[] bytes) throws IOException {
        BufferedImage raw;
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw new IOException("Unsupported image format");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                long pixels = (long) reader.getWidth(0) * reader.getHeight(0);
                if (pixels <= 0 || pixels > MAX_PIXELS) {
                    throw new IOException("Image is too large: " + reader.getWidth(0) + "x" + reader.getHeight(0));
                }
                JpegScans.of(bytes).requireFew();
                raw = reader.read(0);
            } finally {
                reader.dispose();
            }
        }
        return orient(toRgb(raw), exifOrientation(bytes));
    }

    /**
     * A small copy of the photo for measuring it: the longest side is at most {@code 2 * maxSide}, as opaque RGB and
     * without the EXIF turn. Rows and columns are skipped while reading, so a 12000 x 12000 baseline JPEG or PNG needs
     * memory for the small copy only. A larger WebP or JPEG in several scans than {@link #MAX_WHOLE_PIXELS} is refused: its
     * decoder keeps all of it in memory.
     */
    public static BufferedImage decodeReduced(byte[] bytes, int maxSide) throws IOException {
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw new IOException("Unsupported image format");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                JpegScans scans = JpegScans.of(bytes);
                scans.requireFew();
                boolean rowByRow = format.equals("png") || (format.startsWith("jp") && !scans.wholeInMemory());
                if (width <= 0 || height <= 0 || (!rowByRow && (long) width * height > MAX_WHOLE_PIXELS)) {
                    throw new IOException("Image is too large to measure: " + width + "x" + height);
                }
                int step = Math.max(1, Math.ceilDiv(Math.max(width, height), 2 * maxSide));
                ImageReadParam param = reader.getDefaultReadParam();
                param.setSourceSubsampling(step, step, 0, 0);
                return toRgb(reader.read(0, param));
            } finally {
                reader.dispose();
            }
        }
    }

    /**
     * How the picture of a JPEG is split into scans.
     *
     * @param count         scans of the picture, 0 when the file is not a JPEG
     * @param wholeInMemory the decoder keeps all of it in memory: it is progressive, or a scan has only some of its
     *                      colour components
     */
    record JpegScans(int count, boolean wholeInMemory) {

        /**
         * Finds the markers the way the decoder (libjpeg) does: bytes between segments are skipped, so a stray byte
         * cannot hide a marker. Embedded thumbnails are inside a segment and do not count.
         */
        static JpegScans of(byte[] b) {
            if (b.length < 4 || (b[0] & 0xFF) != 0xFF || (b[1] & 0xFF) != 0xD8) {
                return new JpegScans(0, false);
            }
            int count = 0;
            int components = 0;
            boolean whole = false;
            int pos = 2;
            while (pos + 1 < b.length) {
                int marker = b[pos + 1] & 0xFF;
                if ((b[pos] & 0xFF) != 0xFF || marker == 0xFF) {
                    pos++;
                    continue;
                }
                pos += 2;
                if (marker == 0xD9 && count > 0) {
                    break;
                }
                if (marker <= 0x01 || (marker >= 0xD0 && marker <= 0xD9)) {
                    // Picture data (a stuffed zero) or a marker without a segment.
                    continue;
                }
                if (pos + 2 > b.length) {
                    break;
                }
                int length = ((b[pos] & 0xFF) << 8) | (b[pos + 1] & 0xFF);
                if (marker == 0xDA) {
                    count++;
                    whole |= length < 3 || pos + 2 >= b.length || (b[pos + 2] & 0xFF) != components;
                } else if (marker >= 0xC0 && marker <= 0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC) {
                    components = length < 8 || pos + 7 >= b.length ? 0 : b[pos + 7] & 0xFF;
                    whole |= (marker & 3) == 2;
                }
                pos += Math.max(2, length);
            }
            return new JpegScans(count, whole);
        }

        void requireFew() throws IOException {
            if (count > MAX_SCANS) {
                throw new IOException("JPEG has too many scans: " + count);
            }
        }
    }

    /** Copy as opaque RGB; transparent pixels become white. */
    public static BufferedImage toRgb(BufferedImage image) {
        if (image.getType() == BufferedImage.TYPE_INT_RGB) {
            return image;
        }
        BufferedImage rgb = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = rgb.createGraphics();
        g.setColor(java.awt.Color.WHITE);
        g.fillRect(0, 0, image.getWidth(), image.getHeight());
        g.drawImage(image, 0, 0, null);
        g.dispose();
        return rgb;
    }

    /** Bilinear resize to exactly {@code width} x {@code height}. */
    public static BufferedImage resize(BufferedImage image, int width, int height) {
        BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.drawImage(image, 0, 0, width, height, null);
        g.dispose();
        return out;
    }

    /** Applies an EXIF orientation value (1-8); other values leave the image as it is. */
    static BufferedImage orient(BufferedImage image, int orientation) {
        if (orientation < 2 || orientation > 8) {
            return image;
        }
        int w = image.getWidth();
        int h = image.getHeight();
        boolean swap = orientation >= 5;
        AffineTransform t = new AffineTransform();
        switch (orientation) {
            case 2 -> { t.translate(w, 0); t.scale(-1, 1); }
            case 3 -> { t.translate(w, h); t.rotate(Math.PI); }
            case 4 -> { t.translate(0, h); t.scale(1, -1); }
            case 5 -> { t.rotate(-Math.PI / 2); t.scale(-1, 1); }
            case 6 -> { t.translate(h, 0); t.rotate(Math.PI / 2); }
            case 7 -> { t.scale(-1, 1); t.translate(-h, 0); t.translate(0, w); t.rotate(3 * Math.PI / 2); }
            case 8 -> { t.translate(0, w); t.rotate(3 * Math.PI / 2); }
            default -> { }
        }
        BufferedImage out = new BufferedImage(swap ? h : w, swap ? w : h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.drawImage(image, t, null);
        g.dispose();
        return out;
    }

    /** EXIF orientation of a JPEG (1 when absent or not a JPEG). Reads only the APP1 segment headers. */
    static int exifOrientation(byte[] b) {
        if (b.length < 4 || (b[0] & 0xFF) != 0xFF || (b[1] & 0xFF) != 0xD8) {
            return 1;
        }
        int pos = 2;
        while (pos + 4 <= b.length && (b[pos] & 0xFF) == 0xFF) {
            int marker = b[pos + 1] & 0xFF;
            int length = ((b[pos + 2] & 0xFF) << 8) | (b[pos + 3] & 0xFF);
            if (marker == 0xDA || length < 2) {
                return 1;
            }
            int start = pos + 4;
            if (marker == 0xE1 && start + 6 <= b.length && b[start] == 'E' && b[start + 1] == 'x'
                    && b[start + 2] == 'i' && b[start + 3] == 'f') {
                return tiffOrientation(b, start + 6, Math.min(b.length, pos + 2 + length));
            }
            pos += 2 + length;
        }
        return 1;
    }

    private static int tiffOrientation(byte[] b, int tiff, int end) {
        if (tiff + 8 > end) {
            return 1;
        }
        boolean little = b[tiff] == 'I' && b[tiff + 1] == 'I';
        int ifd = tiff + (int) read(b, tiff + 4, 4, little);
        if (ifd < tiff || ifd + 2 > end) {
            return 1;
        }
        int entries = (int) read(b, ifd, 2, little);
        for (int i = 0; i < entries; i++) {
            int entry = ifd + 2 + i * 12;
            if (entry + 12 > end) {
                return 1;
            }
            if (read(b, entry, 2, little) == 0x0112) {
                int value = (int) read(b, entry + 8, 2, little);
                return value >= 1 && value <= 8 ? value : 1;
            }
        }
        return 1;
    }

    private static long read(byte[] b, int at, int bytes, boolean little) {
        long value = 0;
        for (int i = 0; i < bytes; i++) {
            int v = b[at + i] & 0xFF;
            value = little ? value | ((long) v << (8 * i)) : (value << 8) | v;
        }
        return value;
    }
}
