package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.jeparla.common.error.ApiException;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Duration;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.junit.jupiter.api.Test;

/** A catalog PDF is read in a process of its own (#695): the same answer, and its end is not the end of the API. */
class PdfProcessTests {

    private static byte[] catalog(int pages, int width, int height) throws Exception {
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) {
                PDPage page = new PDPage();
                document.addPage(page);
                BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
                image.setRGB(5 + i, 5, Color.YELLOW.getRGB());
                try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                    content.drawImage(LosslessFactory.createFromImage(document, image), 50, 300, 300, 400);
                    content.beginText();
                    content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                    content.newLineAtOffset(60, 250);
                    content.showText("Ring " + i);
                    content.endText();
                }
            }
            document.save(out);
            return out.toByteArray();
        }
    }

    private static byte[] catalog(int pages) throws Exception {
        return catalog(pages, 900, 1200);
    }

    @Test
    void readsTheSameAsInsideTheApi() throws Exception {
        byte[] pdf = catalog(2);
        assertThat(PdfProcess.pages(pdf)).usingRecursiveComparison().isEqualTo(CatalogPages.read(pdf));
        assertThat(PdfProcess.photos(pdf)).usingRecursiveComparison().isEqualTo(CatalogPdf.read(pdf));
        assertThat(PdfProcess.photos(pdf).photos()).hasSize(2);
    }

    @Test
    void saysWhyAFileIsRefused() throws Exception {
        assertThatThrownBy(() -> PdfProcess.photos("%PDF-1.7 not really".getBytes()))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("merchant.pdf_invalid"));
        byte[] long31 = catalog(CatalogPdf.MAX_PAGES + 1);
        assertThatThrownBy(() -> PdfProcess.pages(long31))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("merchant.pdf_pages"));
    }

    @Test
    void aFileThatUsesUpTheMemoryOrTheTimeEndsOnlyItsProcess() throws Exception {
        byte[] pdf = catalog(1);
        // Its picture needs more than the process gets: it ends with an OutOfMemoryError.
        byte[] large = catalog(1, 4000, 5000);
        assertThatThrownBy(() -> PdfProcess.run(PdfProcess.command("48m", PdfWorker.PHOTOS), PdfProcess.MAX_TIME, large,
                PdfWorker::readPhotos))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("merchant.pdf_invalid"));
        assertThatThrownBy(() -> PdfProcess.run(PdfProcess.command(PdfProcess.MEMORY, PdfWorker.PHOTOS),
                Duration.ofMillis(1), pdf, PdfWorker::readPhotos))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("merchant.pdf_invalid"));
        assertThat(PdfProcess.photos(pdf).photos()).hasSize(1);
    }
}
