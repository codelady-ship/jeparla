package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.jeparla.common.error.ApiException;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.time.Duration;
import java.util.List;
import java.util.zip.Deflater;
import java.util.zip.DeflaterOutputStream;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.cos.COSStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.common.PDStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.junit.jupiter.api.Test;

/** Small files that would cost the server gigabytes or hours are refused, ordinary catalogs are not. */
class PdfLimitsTests {

    private static byte[] packed(byte[] once) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (OutputStream packer = new DeflaterOutputStream(out, new Deflater(9))) {
            packer.write(once);
        }
        return out.toByteArray();
    }

    private static byte[] packed(long zeros) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (OutputStream packer = new DeflaterOutputStream(out, new Deflater(9))) {
            byte[] block = new byte[1 << 20];
            for (long i = 0; i < zeros; i += block.length) {
                packer.write(block);
            }
        }
        return out.toByteArray();
    }

    private static COSStream stream(PDDocument document, byte[] packed) throws IOException {
        COSStream stream = document.getDocument().createCOSStream();
        try (OutputStream raw = stream.createRawOutputStream()) {
            raw.write(packed);
        }
        stream.setItem(COSName.FILTER, COSName.FLATE_DECODE);
        return stream;
    }

    private static byte[] saved(PDDocument document) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        document.save(out);
        return out.toByteArray();
    }

    private static byte[] page(PDDocument document, COSStream content) throws IOException {
        PDPage page = new PDPage(PDRectangle.A4);
        page.getCOSObject().setItem(COSName.CONTENTS, content);
        document.addPage(page);
        return saved(document);
    }

    private static void refusedByBoth(byte[] pdf) {
        assertThat(pdf.length).isLessThan(2 * 1024 * 1024);
        assertThatThrownBy(() -> CatalogPdf.read(pdf))
                .isInstanceOf(CatalogPdf.Refused.class).hasMessage("merchant.pdf_invalid");
        assertThatThrownBy(() -> CatalogPages.read(pdf)).isInstanceOf(ApiException.class);
    }

    @Test
    void aPageThatUnpacksToMoreThanTheLimitIsRefused() throws Exception {
        try (PDDocument document = new PDDocument()) {
            refusedByBoth(page(document, stream(document, packed(PdfLimits.MAX_STREAM + (2 << 20)))));
        }
    }

    @Test
    void dataPackedTwiceIsMeasuredToo() throws Exception {
        try (PDDocument document = new PDDocument()) {
            COSStream content = stream(document, packed(packed(PdfLimits.MAX_STREAM + (2 << 20))));
            COSArray twice = new COSArray();
            twice.add(COSName.FLATE_DECODE);
            twice.add(COSName.FLATE_DECODE);
            content.setItem(COSName.FILTER, twice);
            refusedByBoth(page(document, content));
        }
    }

    @Test
    void aRowThatIsSaidToBeHugeIsRefused() throws Exception {
        try (PDDocument document = new PDDocument()) {
            COSStream content = stream(document, packed(1));
            COSDictionary rows = new COSDictionary();
            rows.setInt(COSName.PREDICTOR, 12);
            rows.setInt(COSName.COLUMNS, 2_000_000_000);
            content.setItem(COSName.DECODE_PARMS, rows);
            refusedByBoth(page(document, content));
        }
    }

    @Test
    void formsThatDrawEachOtherEndWithTheTime() throws Exception {
        try (PDDocument document = new PDDocument()) {
            PDFormXObject inner = null;
            for (int level = 0; level < 12; level++) {
                PDFormXObject form = new PDFormXObject(document);
                form.setBBox(new PDRectangle(100, 100));
                PDResources resources = new PDResources();
                String body = inner == null ? "q Q " : ("/" + resources.add(inner).getName() + " Do ").repeat(10);
                form.setResources(resources);
                try (OutputStream out = form.getCOSObject().createOutputStream(COSName.FLATE_DECODE)) {
                    out.write(body.getBytes());
                }
                inner = form;
            }
            PDPage page = new PDPage(PDRectangle.A4);
            document.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                content.drawForm(inner);
            }
            PdfLimits limits = new PdfLimits(Duration.ofMillis(300));
            assertThatThrownBy(() -> limits.new Text().getText(document)).isInstanceOf(PdfLimits.TooMuch.class);
            assertThatThrownBy(() -> limits.renderer(document).renderImage(0)).isInstanceOf(PdfLimits.TooMuch.class);
        }
    }

    private static PDImageXObject gray(PDDocument document, int width, int height) throws IOException {
        COSStream stream = stream(document, packed((long) width * height));
        stream.setItem(COSName.TYPE, COSName.XOBJECT);
        stream.setItem(COSName.SUBTYPE, COSName.IMAGE);
        stream.setInt(COSName.WIDTH, width);
        stream.setInt(COSName.HEIGHT, height);
        stream.setInt(COSName.BITS_PER_COMPONENT, 8);
        stream.setItem(COSName.COLORSPACE, COSName.DEVICEGRAY);
        return new PDImageXObject(new PDStream(stream), null);
    }

    @Test
    void theMaskAndTheJpegItselfCountAsTheSizeOfAPicture() throws Exception {
        try (PDDocument document = new PDDocument()) {
            PDImageXObject plain = gray(document, 300, 300);
            assertThat(PdfLimits.decodable(plain)).isTrue();
            plain.getCOSObject().setItem(COSName.SMASK, gray(document, 9000, 9000));
            assertThat(PdfLimits.decodable(plain)).isFalse();

            ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
            ImageIO.write(new BufferedImage(7000, 6000, BufferedImage.TYPE_BYTE_GRAY), "jpg", jpeg);
            COSStream stream = stream(document, jpeg.toByteArray());
            stream.setItem(COSName.FILTER, COSName.DCT_DECODE);
            stream.setInt(COSName.WIDTH, 300);
            stream.setInt(COSName.HEIGHT, 300);
            assertThat(PdfLimits.decodable(new PDImageXObject(new PDStream(stream), null))).isFalse();
        }
    }

    /** One page with one JPEG that says it is 900x900. */
    private static byte[] withJpeg(byte[] jpeg) throws IOException {
        return withPicture(jpeg, COSName.DCT_DECODE, 900, false);
    }

    /** One page with one square picture as it is packed, and if {@code drawn} a red ring in lines and a text. */
    private static byte[] withPicture(byte[] packed, COSName filter, int side, boolean drawn) throws IOException {
        try (PDDocument document = new PDDocument()) {
            COSStream stream = stream(document, packed);
            stream.setItem(COSName.TYPE, COSName.XOBJECT);
            stream.setItem(COSName.SUBTYPE, COSName.IMAGE);
            stream.setItem(COSName.FILTER, filter);
            stream.setItem(COSName.COLORSPACE, COSName.DEVICERGB);
            stream.setInt(COSName.BITS_PER_COMPONENT, 8);
            stream.setInt(COSName.WIDTH, side);
            stream.setInt(COSName.HEIGHT, side);
            PDPage page = new PDPage(PDRectangle.A4);
            // By hand: PDFBox does not even make the object of a format it cannot read.
            COSDictionary pictures = new COSDictionary();
            pictures.setItem(COSName.getPDFName("Im1"), stream);
            page.setResources(new PDResources());
            page.getResources().getCOSObject().setItem(COSName.XOBJECT, pictures);
            document.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(document, page,
                    PDPageContentStream.AppendMode.APPEND, false)) {
                if (drawn) {
                    content.setStrokingColor(Color.RED);
                    content.addRect(100, 400, 200, 200);
                    content.stroke();
                    content.beginText();
                    content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 14);
                    content.newLineAtOffset(50, 30);
                    content.showText("Ring 585 3.2 g 1250 AZN");
                    content.endText();
                }
            }
            COSArray contents = new COSArray();
            COSStream draw = document.getDocument().createCOSStream();
            try (OutputStream out = draw.createOutputStream()) {
                out.write("q 300 0 0 300 50 50 cm /Im1 Do Q ".getBytes());
            }
            contents.add(draw);
            contents.add(page.getCOSObject().getDictionaryObject(COSName.CONTENTS));
            page.getCOSObject().setItem(COSName.CONTENTS, contents);
            return saved(document);
        }
    }

    private static byte[] jpeg(int width, int height) throws IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.ORANGE);
        g.fillOval(0, 0, width, height);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", out);
        return out.toByteArray();
    }

    /** With blocks of {@code size} bytes in all before everything else, as a print colour profile is stored. */
    private static byte[] withProfile(byte[] jpeg, int size) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, 2);
        for (int left = size; left > 0; left -= 65_000) {
            int length = Math.min(left, 65_000) + 2;
            out.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xEB, (byte) (length >> 8), (byte) length});
            out.writeBytes(new byte[length - 2]);
        }
        out.write(jpeg, 2, jpeg.length - 2);
        return out.toByteArray();
    }

    @Test
    void aJpegWithALargeProfileOrALineFeedInFrontIsRead() throws Exception {
        byte[] plain = jpeg(900, 900);
        byte[] fed = new byte[plain.length + 1];
        fed[0] = '\n';
        System.arraycopy(plain, 0, fed, 1, plain.length);
        for (byte[] jpeg : List.of(plain, withProfile(plain, 200_000), withProfile(plain, 560_000), fed)) {
            byte[] pdf = withJpeg(jpeg);
            assertThat(CatalogPdf.read(pdf).photos()).singleElement()
                    .satisfies(p -> assertThat(List.of(p.width(), p.height())).containsExactly(900, 900));
            assertThat(CatalogPages.read(pdf).pages().getFirst().photos()).singleElement()
                    .satisfies(p -> assertThat(List.of(p.width(), p.height())).containsExactly(900, 900));
        }
    }

    @Test
    void aPageWithoutItsOnlyPictureIsNoDraft() throws Exception {
        for (byte[] jpeg : List.of(jpeg(7000, 6000), withProfile(jpeg(7000, 6000), 560_000), new byte[] {1, 2, 3})) {
            byte[] pdf = withJpeg(jpeg);
            assertThat(CatalogPdf.read(pdf)).isEqualTo(new CatalogPdf.Found(List.of(), 1));
            assertThat(CatalogPages.read(pdf).pages().getFirst().photos()).isEmpty();
        }
    }

    @Test
    void aPageWhosePictureCannotBeReadIsSkippedAndCountedAlsoWithAText() throws Exception {
        for (COSName filter : List.of(COSName.JPX_DECODE, COSName.JBIG2_DECODE, COSName.DCT_DECODE)) {
            byte[] pdf = withPicture(new byte[] {1, 2, 3, 4, 5, 6, 7, 8}, filter, 900, true);
            assertThat(CatalogPdf.read(pdf)).as(filter.getName()).isEqualTo(new CatalogPdf.Found(List.of(), 1));
        }
    }

    @Test
    void anIconThatCannotBeReadDoesNotCostTheDrawnProduct() throws Exception {
        for (COSName filter : List.of(COSName.JPX_DECODE, COSName.JBIG2_DECODE, COSName.DCT_DECODE)) {
            CatalogPdf.Found found = CatalogPdf.read(withPicture(new byte[] {1, 2, 3}, filter, 40, true));
            assertThat(found.photos()).as(filter.getName()).hasSize(1);
            assertThat(found.skippedPages()).isZero();
        }
    }

    @Test
    void anOrdinaryCatalogIsWithinTheLimits() throws Exception {
        byte[] pdf = CatalogPagesTests.catalog();
        assertThatCode(() -> new PdfLimits().check(pdf)).doesNotThrowAnyException();
        try (PDDocument document = Loader.loadPDF(pdf)) {
            assertThatCode(() -> new PdfLimits().check(document)).doesNotThrowAnyException();
        }

        BufferedImage photo = new BufferedImage(5000, 6000, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = photo.createGraphics();
        g.setColor(Color.ORANGE);
        g.fillRect(0, 0, 5000, 6000);
        g.dispose();
        try (PDDocument document = new PDDocument()) {
            PDPage page = new PDPage(PDRectangle.A4);
            document.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                content.drawImage(LosslessFactory.createFromImage(document, photo), 50, 50, 300, 360);
            }
            List<CatalogPdf.Photo> photos = CatalogPdf.read(saved(document)).photos();
            assertThat(photos).hasSize(1);
            assertThat(photos.getFirst().height()).isEqualTo(CatalogPdf.MAX_OUTPUT_SIDE);
        }
    }
}
