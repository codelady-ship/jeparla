package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.jeparla.common.error.ApiException;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.junit.jupiter.api.Test;

/** A catalog with invented pieces, read page by page for the admin's store intake (#646). */
public class CatalogPagesTests {

    private static PDImageXObject photo(PDDocument document, int width, int height, Color color) throws IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(color);
        g.fillRect(0, 0, width, height);
        g.dispose();
        return LosslessFactory.createFromImage(document, image);
    }

    private static void write(PDPageContentStream content, int size, float x, float y, String text) throws IOException {
        content.beginText();
        content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), size);
        content.newLineAtOffset(x, y);
        content.showText(text);
        content.endText();
    }

    /**
     * Page 1: the cover, with the photo of the first piece. Page 2: that piece, its studio and its own photo, a table.
     * Page 3: two pieces side by side, the second with a photo that is too small. A logo is on every page.
     */
    public static byte[] catalog() throws IOException {
        try (PDDocument document = new PDDocument()) {
            PDImageXObject logo = photo(document, 300, 300, Color.BLACK);
            PDImageXObject studio = photo(document, 700, 900, Color.ORANGE);
            for (int i = 1; i <= 3; i++) {
                PDPage page = new PDPage(PDRectangle.A4);
                document.addPage(page);
                try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                    content.drawImage(logo, 540, 790, 30, 30);
                    write(content, 8, 40, 800, "Uydurma Jewels");
                    if (i == 1) {
                        content.drawImage(studio, 100, 300, 300, 400);
                        write(content, 12, 100, 250, "@uydurma.jewels");
                        write(content, 12, 100, 230, "WhatsApp +994 50 000 00 11");
                    } else if (i == 2) {
                        content.drawImage(studio, 40, 400, 240, 320);
                        content.drawImage(photo(document, 640, 800, Color.PINK), 300, 400, 200, 250);
                        write(content, 9, 60, 420, "AI studio photo");
                        write(content, 9, 320, 420, "Original");
                        write(content, 20, 40, 360, "01 Gold ring");
                        write(content, 14, 420, 360, "365 AZN");
                        write(content, 8, 40, 330, "Metal");
                        write(content, 8, 100, 330, "Fineness");
                        write(content, 10, 40, 316, "Gold");
                        write(content, 10, 100, 316, "585");
                    } else {
                        content.drawImage(photo(document, 620, 700, Color.CYAN), 40, 450, 220, 250);
                        content.drawImage(photo(document, 320, 400, Color.GREEN), 320, 450, 220, 250);
                        write(content, 12, 40, 430, "02 Silver ring");
                        write(content, 12, 320, 430, "03 Silver pendant");
                        write(content, 12, 40, 410, "80 AZN");
                        write(content, 12, 320, 410, "95 AZN");
                    }
                }
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            document.save(out);
            return out.toByteArray();
        }
    }

    @Test
    void everyPhotoComesWithTheWordsThatBelongToIt() throws Exception {
        List<CatalogPages.Page> pages = CatalogPages.read(catalog()).pages();

        assertThat(pages).hasSize(3);
        assertThat(pages.get(0).text()).startsWith("Uydurma Jewels").contains("@uydurma.jewels");
        // The cover shows the same photo as the page of the piece: both have it, the logo is nowhere.
        assertThat(pages).extracting(page -> page.photos().size()).containsExactly(1, 2, 2);

        CatalogPages.Page piece = pages.get(1);
        assertThat(piece.text()).contains("01 Gold ring\n365 AZN\n").contains("Metal: Gold\nFineness: 585");
        assertThat(piece.photos()).extracting(CatalogPages.Photo::label).containsExactly("AI studio photo", "Original");
        assertThat(piece.photos().getFirst().width()).isEqualTo(700);

        List<CatalogPages.Photo> two = pages.get(2).photos();
        assertThat(two).extracting(CatalogPages.Photo::caption)
                .containsExactly("02 Silver ring\n80 AZN", "03 Silver pendant\n95 AZN");
        assertThat(two).extracting(CatalogPages.Photo::largeEnough).containsExactly(true, false);
    }

    @Test
    void whatIsNoPdfIsRefused() {
        assertThatThrownBy(() -> CatalogPages.read("%PDF-1.7 not really".getBytes()))
                .isInstanceOf(ApiException.class);
    }
}
