package az.jeparla.merchant;

import az.jeparla.common.error.ApiException;
import az.jeparla.common.i18n.SearchText;
import java.awt.geom.GeneralPath;
import java.awt.geom.Point2D;
import java.awt.geom.Rectangle2D;
import java.io.IOException;
import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.contentstream.PDFGraphicsStreamEngine;
import org.apache.pdfbox.contentstream.operator.Operator;
import org.apache.pdfbox.cos.COSBase;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.color.PDPattern;
import org.apache.pdfbox.pdmodel.graphics.image.PDImage;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.pdmodel.graphics.pattern.PDTilingPattern;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.apache.pdfbox.util.Matrix;
import org.springframework.http.HttpStatus;

/**
 * A whole catalog PDF for the admin's store intake (#646): the text of every page and its photos with the words that
 * belong to each, so that two pieces on one page are not mixed up. The limits against hostile files are those of
 * {@link CatalogPdf}; besides, a page without a photo is not rendered (its text is enough) and a picture that is on
 * {@value #DECORATION_PAGES} pages or more is a logo.
 */
public final class CatalogPages {

    private static final int DECORATION_PAGES = 3;
    /** A page with more pieces of text is no product page: its tables are not read. */
    private static final int MAX_TABLE_WORDS = 3000;
    /** A longer row is cut into pieces. */
    private static final int MAX_ROW = 500;
    /** A table of a catalog page: the word above, its value below. */
    private static final Set<String> LABELS = Set.of("metal", "eyar", "olcu", "ceki", "qiymet", "das", "qas", "material",
            "proba", "fineness", "purity", "size", "weight", "price", "stone", "металл", "проба", "размер", "вес", "цена",
            "вставка", "материал");

    /** @param title the title in the file's own properties, or null */
    public record Catalog(String title, List<Page> pages) {
    }

    /** @param text the page row by row, cleaned; "" without any */
    public record Page(int number, String text, List<Photo> photos) {
    }

    /**
     * @param label   the words printed on the photo
     * @param caption the words under it, down to the next photo
     */
    public record Photo(byte[] jpeg, int width, int height, String label, String caption) {

        /** Whether it may be a product photo at all: the same limit as for a seller's own. */
        public boolean largeEnough() {
            return Math.max(width, height) >= PhotoQuality.MIN_LONG_SIDE
                    && Math.min(width, height) >= PhotoQuality.MIN_SHORT_SIDE;
        }
    }

    private record Image(byte[] jpeg, int width, int height) {
    }

    /** What is drawn on a page, from its top left corner. */
    private record Placed(COSBase key, Rectangle2D area) {
    }

    private record Words(String text, double x, double right, double y, double size) {

        double middle() {
            return (x + right) / 2;
        }
    }

    private CatalogPages() {
    }

    /** @throws ApiException 400 when the file cannot be read, is encrypted or has too many pages */
    public static Catalog read(byte[] pdf) {
        return PdfLimits.alone(() -> readAlone(pdf));
    }

    private static Catalog readAlone(byte[] pdf) {
        PdfLimits limits = new PdfLimits();
        try {
            limits.check(pdf);
        } catch (PdfLimits.TooMuch e) {
            throw refused("merchant.pdf_invalid");
        }
        try (PDDocument document = Loader.loadPDF(pdf)) {
            if (document.isEncrypted()) {
                throw refused("merchant.pdf_encrypted");
            }
            if (document.getNumberOfPages() > CatalogPdf.MAX_PAGES) {
                throw refused("merchant.pdf_pages").withArgs(CatalogPdf.MAX_PAGES);
            }
            limits.check(document);
            Map<COSBase, Image> images = new IdentityHashMap<>();
            Map<COSBase, Integer> uses = new IdentityHashMap<>();
            List<List<Placed>> placed = new ArrayList<>();
            for (PDPage page : document.getPages()) {
                Pictures pictures = new Pictures(page, images, limits);
                pictures.processPage(page);
                pictures.found.forEach(p -> uses.merge(p.key(), 1, Integer::sum));
                placed.add(pictures.found);
            }
            List<Page> pages = new ArrayList<>();
            for (int i = 0; i < placed.size(); i++) {
                List<Words> words = words(document, i + 1, limits);
                List<Placed> photos = placed.get(i).stream().filter(p -> uses.get(p.key()) < DECORATION_PAGES).toList();
                pages.add(new Page(i + 1, join(words), photos.stream().map(p -> {
                    Image image = images.get(p.key());
                    return new Photo(image.jpeg(), image.width(), image.height(),
                            join(words.stream().filter(w -> p.area().contains(w.middle(), w.y())).toList()),
                            join(under(p, photos, words)));
                }).toList()));
            }
            String title = document.getDocumentInformation().getTitle();
            return new Catalog(title == null ? null : DraftSuggestions.text(title), pages);
        } catch (IOException e) {
            throw refused("merchant.pdf_invalid");
        } catch (ApiException e) {
            throw e;
        } catch (RuntimeException e) {
            // PDFBox answers some broken files with an unchecked exception.
            throw refused("merchant.pdf_invalid");
        }
    }

    private static ApiException refused(String code) {
        return new ApiException(HttpStatus.BAD_REQUEST, code, "key");
    }

    private static List<Words> under(Placed photo, List<Placed> photos, List<Words> words) {
        Rectangle2D area = photo.area();
        double next = photos.stream().map(Placed::area)
                .filter(other -> other.getY() >= area.getMaxY() - 1 && other.getX() < area.getMaxX()
                        && other.getMaxX() > area.getX())
                .mapToDouble(Rectangle2D::getY).min().orElse(Double.MAX_VALUE);
        return words.stream().filter(w -> w.middle() >= area.getX() && w.middle() <= area.getMaxX()
                && w.y() > area.getMaxY() && w.y() < next).toList();
    }

    private static String join(List<Words> words) {
        String text = DraftSuggestions.text(String.join("\n", words.stream().map(Words::text).toList()));
        return text == null ? "" : text;
    }

    // ------------------------------------------------------------------ text

    /** The page's words in rows; what stands far apart in a row is apart here too, and tables are "label: value". */
    private static List<Words> words(PDDocument document, int page, PdfLimits limits) throws IOException {
        List<Words> found = new ArrayList<>();
        PDFTextStripper stripper = limits.new Text() {
            @Override
            protected void writeString(String text, List<TextPosition> positions) {
                TextPosition first = positions.getFirst();
                TextPosition last = positions.getLast();
                add(found, new Words(text.replace('\u00A0', ' '), first.getXDirAdj(),
                        last.getXDirAdj() + last.getWidthDirAdj(), first.getYDirAdj(),
                        Math.max(first.getFontSizeInPt(), 1)));
            }
        };
        stripper.setSortByPosition(true);
        stripper.setStartPage(page);
        stripper.setEndPage(page);
        stripper.getText(document);
        return found.size() > MAX_TABLE_WORDS ? found : labelled(found);
    }

    private static void add(List<Words> row, Words next) {
        if (!row.isEmpty()) {
            Words last = row.getLast();
            double size = Math.max(last.size(), next.size());
            if (last.text().length() < MAX_ROW && Math.abs(last.y() - next.y()) < size / 2
                    && next.x() >= last.x() && next.x() - last.right() < 1.2 * size) {
                row.set(row.size() - 1, new Words(last.text() + " " + next.text(), last.x(), next.right(), last.y(), size));
                return;
            }
        }
        row.add(next);
    }

    private static List<Words> labelled(List<Words> words) {
        List<Words> out = new ArrayList<>(words);
        for (Words label : words) {
            if (!LABELS.contains(SearchText.fold(label.text()).strip())) {
                continue;
            }
            out.stream().filter(w -> w.y() > label.y() && w.y() - label.y() < 3 * Math.max(w.size(), label.size())
                    && Math.abs(w.x() - label.x()) < 3).findFirst().ifPresent(value -> {
                        out.set(out.indexOf(value), new Words(label.text() + ": " + value.text(), value.x(),
                                value.right(), value.y(), value.size()));
                        out.remove(label);
                    });
        }
        return out;
    }

    // ------------------------------------------------------------------ pictures

    /** Where each picture is seen on the page: inside its clip, also when it fills a shape as a pattern. */
    private static final class Pictures extends PDFGraphicsStreamEngine {

        private final Map<COSBase, Image> images;
        private final PdfLimits limits;
        private final PDRectangle box;
        private final List<Placed> found = new ArrayList<>();
        private final GeneralPath path = new GeneralPath();
        private boolean clip;
        private int rule;
        private Rectangle2D filled;

        Pictures(PDPage page, Map<COSBase, Image> images, PdfLimits limits) {
            super(page);
            this.box = page.getCropBox();
            this.images = images;
            this.limits = limits;
        }

        @Override
        protected void processOperator(Operator operator, List<COSBase> operands) throws IOException {
            limits.inTime();
            // A picture inside the text of the page is never a product photo, and reading it would unpack it.
            if (operator.getImageData() == null) {
                super.processOperator(operator, operands);
            }
        }

        @Override
        public void drawImage(PDImage drawn) throws IOException {
            if (!(drawn instanceof PDImageXObject image) || !readable(image)) {
                return;
            }
            COSBase key = image.getCOSObject();
            Rectangle2D area = filled;
            if (area == null) {
                Matrix ctm = getGraphicsState().getCurrentTransformationMatrix();
                area = new GeneralPath(new Rectangle2D.Double(0, 0, 1, 1)).createTransformedShape(ctm.createAffineTransform())
                        .getBounds2D();
                area = area.createIntersection(getGraphicsState().getCurrentClippingPath().getBounds2D());
            }
            if (area.getWidth() <= 1 || area.getHeight() <= 1 || found.stream().anyMatch(p -> p.key() == key)) {
                return;
            }
            found.add(new Placed(key, new Rectangle2D.Double(area.getX() - box.getLowerLeftX(),
                    box.getUpperRightY() - area.getMaxY(), area.getWidth(), area.getHeight())));
        }

        /** Decodes the picture once; false for icons, huge pictures and formats without a decoder here. */
        private boolean readable(PDImageXObject image) throws IOException {
            COSBase key = image.getCOSObject();
            if (images.containsKey(key)) {
                return images.get(key) != null;
            }
            if (image.getWidth() < CatalogPdf.MIN_SIDE || image.getHeight() < CatalogPdf.MIN_SIDE
                    || images.size() >= CatalogPdf.MAX_IMAGES) {
                return false;
            }
            Image decoded = null;
            try {
                if (PdfLimits.decodable(image)) {
                    var rgb = CatalogPdf.fitted(image.getImage());
                    decoded = new Image(CatalogPdf.jpeg(rgb), rgb.getWidth(), rgb.getHeight());
                }
            } catch (IOException | RuntimeException e) {
                // JBIG2, JPEG 2000 or a broken stream: the page is read without it.
            }
            images.put(key, decoded);
            return decoded != null;
        }

        private void fill() throws IOException {
            if (filled == null && getGraphicsState().getNonStrokingColorSpace() instanceof PDPattern space
                    && space.getPattern(getGraphicsState().getNonStrokingColor()) instanceof PDTilingPattern pattern) {
                filled = path.getBounds2D().createIntersection(
                        getGraphicsState().getCurrentClippingPath().getBounds2D());
                path.reset();
                try {
                    processTilingPattern(pattern, null, null);
                } finally {
                    filled = null;
                }
            }
            endPath();
        }

        @Override
        public void fillPath(int windingRule) throws IOException {
            fill();
        }

        @Override
        public void fillAndStrokePath(int windingRule) throws IOException {
            fill();
        }

        @Override
        public void strokePath() {
            endPath();
        }

        @Override
        public void endPath() {
            if (clip) {
                path.setWindingRule(rule);
                getGraphicsState().intersectClippingPath(path);
                clip = false;
            }
            path.reset();
        }

        @Override
        public void clip(int windingRule) {
            clip = true;
            rule = windingRule;
        }

        @Override
        public void appendRectangle(Point2D p0, Point2D p1, Point2D p2, Point2D p3) {
            path.moveTo(p0.getX(), p0.getY());
            path.lineTo(p1.getX(), p1.getY());
            path.lineTo(p2.getX(), p2.getY());
            path.lineTo(p3.getX(), p3.getY());
            path.closePath();
        }

        @Override
        public void moveTo(float x, float y) {
            path.moveTo(x, y);
        }

        @Override
        public void lineTo(float x, float y) {
            if (path.getCurrentPoint() == null) {
                path.moveTo(x, y);
            } else {
                path.lineTo(x, y);
            }
        }

        @Override
        public void curveTo(float x1, float y1, float x2, float y2, float x3, float y3) {
            if (path.getCurrentPoint() == null) {
                path.moveTo(x3, y3);
            } else {
                path.curveTo(x1, y1, x2, y2, x3, y3);
            }
        }

        @Override
        public Point2D getCurrentPoint() {
            return path.getCurrentPoint();
        }

        @Override
        public void closePath() {
            if (path.getCurrentPoint() != null) {
                path.closePath();
            }
        }

        @Override
        public void shadingFill(COSName name) {
            // No picture.
        }
    }
}
