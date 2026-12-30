package az.jeparla.merchant;

import az.jeparla.common.error.RateLimitExceededException;
import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.zip.DataFormatException;
import java.util.zip.Inflater;
import org.apache.pdfbox.contentstream.operator.Operator;
import org.apache.pdfbox.contentstream.operator.OperatorName;
import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSBase;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.cos.COSObjectKey;
import org.apache.pdfbox.cos.COSStream;
import org.apache.pdfbox.filter.FilterFactory;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.graphics.image.PDImage;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.rendering.PageDrawer;
import org.apache.pdfbox.rendering.PageDrawerParameters;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;

/**
 * What one catalog PDF may cost the server. A PDF is a small program: a few kilobytes can unpack to gigabytes or draw the
 * same thing for hours, and the API ends when its memory does. PDFBox has no limits of its own, so {@link CatalogPdf} and
 * {@link CatalogPages} read a file only through this: one file at a time, its packed data measured before it is opened
 * ({@link #check}), and its pages read until the time or the number of letters is used up.
 */
final class PdfLimits {

    /** One packed stream: more than the largest picture that is read ({@link CatalogPdf#MAX_PIXELS}, RGB). */
    static final long MAX_STREAM = 130L * 1024 * 1024;
    /** All packed streams of a file together. */
    static final long MAX_UNPACKED = 1024L * 1024 * 1024;
    /** Data that is packed twice, after the first step. */
    private static final int MAX_BETWEEN = 40 * 1024 * 1024;
    /** Pixels in a row (or rows) of packed data. */
    private static final int MAX_ROW = 65_535;
    /** A picture inside the text of a page, packed. Product photos are never there. */
    private static final int MAX_INLINE = 64 * 1024;
    /** These unpack to the size of the picture ({@link #decodable}). */
    private static final Set<String> PICTURES = Set.of("DCTDecode", "DCT", "JPXDecode", "JBIG2Decode",
            "CCITTFaxDecode", "CCF");
    /** Letters of a whole file. */
    static final int MAX_GLYPHS = 300_000;
    /** Shorter than the frontend waits for an answer. */
    static final Duration MAX_TIME = Duration.ofSeconds(50);
    private static final long WAIT_SECONDS = 8;

    private static final Semaphore ONE = new Semaphore(1);
    private static final byte[] STREAM = {'s', 't', 'r', 'e', 'a', 'm'};

    /** The file costs too much. Unchecked: PDFBox logs an IOException of a page's operator and goes on. */
    static final class TooMuch extends RuntimeException {

        TooMuch(String what) {
            super(what);
        }
    }

    private final long deadline;
    private long all;
    private int glyphs;
    private boolean leftOut;

    PdfLimits() {
        this(MAX_TIME);
    }

    PdfLimits(Duration time) {
        this.deadline = System.nanoTime() + time.toNanos();
    }

    /** @throws RateLimitExceededException when other catalogs are still being read */
    static <T> T alone(Supplier<T> read) {
        boolean turn = false;
        try {
            turn = ONE.tryAcquire(WAIT_SECONDS, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        if (!turn) {
            throw new RateLimitExceededException(60);
        }
        try {
            return read.get();
        } finally {
            ONE.release();
        }
    }

    /** Before the file is opened, because opening it unpacks some of it already. Nothing unpacked is kept. */
    void check(byte[] pdf) {
        // As PDFBox does it: the two bytes of the zlib header are skipped, whatever they say.
        Inflater inflater = new Inflater(true);
        byte[] out = new byte[64 * 1024];
        try {
            for (int at = next(pdf, 0); at >= 0; at = next(pdf, at)) {
                int data = at;
                while (data < pdf.length && pdf[data] == ' ') {
                    data++;
                }
                // The line may end with CR, LF, both or not at all.
                for (int start = data + 2; start <= data + 4 && start < pdf.length; start++) {
                    inflater.reset();
                    inflater.setInput(pdf, start, pdf.length - start);
                    long one = 0;
                    try {
                        int read;
                        while ((read = inflater.inflate(out)) > 0) {
                            one += read;
                            unpacked(one, read);
                        }
                    } catch (DataFormatException e) {
                        // Not packed this way, or broken from here on: PDFBox gets no more out of it either.
                    }
                }
            }
        } finally {
            inflater.end();
        }
    }

    /** What {@link #check(byte[])} does not see: data packed twice or in another way, and the row sizes it claims. */
    void check(PDDocument document) {
        for (COSObjectKey key : List.copyOf(document.getDocument().getXrefTable().keySet())) {
            inTime();
            if (document.getDocument().getObjectFromPool(key).getObject() instanceof COSStream stream) {
                rowsFit(stream.getDictionaryObject(COSName.DECODE_PARMS, COSName.DP));
                COSBase filters = stream.getFilters();
                if (filters instanceof COSArray several) {
                    unpack(stream, several.toList());
                } else if (filters instanceof COSName one && !one.equals(COSName.FLATE_DECODE)) {
                    unpack(stream, List.of(one));
                }
            }
        }
    }

    private void unpack(COSStream stream, List<? extends COSBase> filters) {
        try {
            InputStream in = stream.createRawInputStream();
            for (int i = 0; i < filters.size(); i++) {
                if (!(filters.get(i) instanceof COSName name) || PICTURES.contains(name.getName())) {
                    return;
                }
                Unpacked out = new Unpacked(i < filters.size() - 1);
                FilterFactory.INSTANCE.getFilter(name).decode(in, out, stream, i);
                in = new ByteArrayInputStream(out.kept.toByteArray());
            }
        } catch (IOException e) {
            // Broken: it is read without it.
        }
    }

    private static void rowsFit(COSBase parameters) {
        if (parameters instanceof COSArray several) {
            for (int i = 0; i < several.size(); i++) {
                rowsFit(several.getObject(i));
            }
        } else if (parameters instanceof COSDictionary one
                && (one.getInt(COSName.COLUMNS) > MAX_ROW || one.getInt(COSName.ROWS) > MAX_ROW)) {
            throw new TooMuch("row size");
        }
    }

    private void unpacked(long one, int more) {
        all += more;
        if (one > MAX_STREAM || all > MAX_UNPACKED) {
            throw new TooMuch("unpacked size");
        }
        inTime();
    }

    /** Counts what a filter writes; only what the next filter reads is kept, and that may not be large. */
    private final class Unpacked extends OutputStream {

        private final ByteArrayOutputStream kept = new ByteArrayOutputStream();
        private final boolean keep;
        private long size;

        Unpacked(boolean keep) {
            this.keep = keep;
        }

        @Override
        public void write(int b) {
            write(new byte[] {(byte) b}, 0, 1);
        }

        @Override
        public void write(byte[] bytes, int from, int length) {
            size += length;
            unpacked(size, length);
            if (keep) {
                if (size > MAX_BETWEEN) {
                    throw new TooMuch("unpacked size");
                }
                kept.write(bytes, from, length);
            }
        }
    }

    /** The position after the next "stream", or -1. */
    private static int next(byte[] pdf, int from) {
        for (int i = from; i <= pdf.length - STREAM.length; i++) {
            int same = 0;
            while (same < STREAM.length && pdf[i + same] == STREAM[same]) {
                same++;
            }
            if (same == STREAM.length) {
                return i + same;
            }
        }
        return -1;
    }

    /** Call for every operator of a page: forms that draw each other many times end here. */
    void inTime() {
        if (System.nanoTime() - deadline > 0) {
            throw new TooMuch("time");
        }
    }

    private void glyph() {
        if (++glyphs > MAX_GLYPHS) {
            throw new TooMuch("text");
        }
    }

    /**
     * Whether the picture may be decoded: not only the size it says it has, also that of its mask (it is scaled to the
     * larger of the two) and the size in the JPEG itself.
     */
    static boolean decodable(PDImage drawn) throws IOException {
        long width = drawn.getWidth();
        long height = drawn.getHeight();
        if (drawn instanceof PDImageXObject image) {
            if (!jpegFits(image)) {
                return false;
            }
            for (PDImageXObject mask : new PDImageXObject[] {image.getSoftMask(), image.getMask()}) {
                if (mask != null) {
                    if (!jpegFits(mask)) {
                        return false;
                    }
                    width = Math.max(width, mask.getWidth());
                    height = Math.max(height, mask.getHeight());
                }
            }
        }
        return width > 0 && height > 0 && width * height <= CatalogPdf.MAX_PIXELS;
    }

    private static boolean jpegFits(PDImageXObject image) throws IOException {
        List<COSName> filters = image.getStream().getFilters();
        if (!filters.contains(COSName.DCT_DECODE) && !filters.contains(COSName.DCT_DECODE_ABBREVIATION)) {
            return true;
        }
        try (InputStream in = image.createInputStream(
                List.of(COSName.DCT_DECODE.getName(), COSName.DCT_DECODE_ABBREVIATION.getName()))) {
            long pixels = jpegPixels(new BufferedInputStream(in));
            return pixels > 0 && pixels <= CatalogPdf.MAX_PIXELS;
        }
    }

    /**
     * Width times height in the frame header of a JPEG, or 0 without one. Read as the decoder does it: after one line
     * feed, past bytes that belong to nothing, and however much stands before it (a print colour profile is larger than
     * half a megabyte, #698).
     */
    static long jpegPixels(InputStream in) throws IOException {
        int first = in.read();
        if (first == '\n') {
            first = in.read();
        }
        if (first != 0xFF || in.read() != 0xD8) {
            return 0;
        }
        while (true) {
            int marker = in.read();
            while (marker >= 0 && marker != 0xFF) {
                marker = in.read();
            }
            while (marker == 0xFF) {
                marker = in.read();
            }
            if (marker < 0 || marker == 0xD9 || marker == 0xDA) {
                return 0;
            }
            if (marker <= 0x01 || marker >= 0xD0 && marker <= 0xD8) {
                continue; // No length follows.
            }
            int length = two(in);
            if (length < 2) {
                return 0;
            }
            if (marker >= 0xC0 && marker <= 0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC) {
                in.read(); // Bits of a sample.
                long height = two(in);
                long width = two(in);
                return height < 0 || width < 0 ? 0 : width * height;
            }
            try {
                in.skipNBytes(length - 2);
            } catch (EOFException e) {
                return 0;
            }
        }
    }

    /** The next two bytes as a number, or -1 at the end. */
    private static int two(InputStream in) throws IOException {
        int high = in.read();
        int low = in.read();
        return high < 0 || low < 0 ? -1 : high << 8 | low;
    }

    /** An icon: a page without it still shows its product. As it is measured for a photo, but on both sides. */
    private static boolean icon(int width, int height) {
        return width > 0 && height > 0 && width < CatalogPdf.MIN_SIDE && height < CatalogPdf.MIN_SIDE;
    }

    /** Whether a picture, not an icon, was left out of a page drawn by {@link #renderer} since the last call. */
    boolean leftOut() {
        boolean was = leftOut;
        leftOut = false;
        return was;
    }

    /** Reads text within the limits. */
    class Text extends PDFTextStripper {

        @Override
        protected void processOperator(Operator operator, List<COSBase> operands) throws IOException {
            inTime();
            super.processOperator(operator, operands);
        }

        @Override
        protected void processTextPosition(TextPosition text) {
            glyph();
            super.processTextPosition(text);
        }
    }

    /** Draws a page within the limits; a picture that is too large is left out. */
    PDFRenderer renderer(PDDocument document) {
        return new PDFRenderer(document) {
            @Override
            protected PageDrawer createPageDrawer(PageDrawerParameters parameters) throws IOException {
                return new PageDrawer(parameters) {
                    @Override
                    protected void processOperator(Operator operator, List<COSBase> operands) throws IOException {
                        inTime();
                        if (operator.getImageData() == null || operator.getImageData().length <= MAX_INLINE) {
                            super.processOperator(operator, operands);
                        }
                    }

                    @Override
                    public void drawImage(PDImage image) throws IOException {
                        if (decodable(image)) {
                            super.drawImage(image);
                        } else if (!icon(image.getWidth(), image.getHeight())) {
                            leftOut = true;
                        }
                    }

                    /** PDFBox logs a picture it cannot read (JPEG 2000, JBIG2, broken) and goes on (#709). */
                    @Override
                    protected void operatorException(Operator operator, List<COSBase> operands, IOException e)
                            throws IOException {
                        if (OperatorName.DRAW_OBJECT.equals(operator.getName()) && !operands.isEmpty()
                                && operands.getFirst() instanceof COSName name && getResources() != null) {
                            COSDictionary objects = getResources().getCOSObject().getCOSDictionary(COSName.XOBJECT);
                            COSStream drawn = objects == null ? null : objects.getCOSStream(name);
                            if (drawn != null && COSName.IMAGE.equals(drawn.getCOSName(COSName.SUBTYPE))
                                    && !icon(drawn.getInt(COSName.WIDTH), drawn.getInt(COSName.HEIGHT))) {
                                leftOut = true;
                            }
                        }
                        super.operatorException(operator, operands, e);
                    }
                };
            }
        };
    }
}
