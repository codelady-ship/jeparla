package az.jeparla.merchant;

import az.jeparla.common.error.ApiException;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.imageio.ImageIO;

/**
 * The program that reads one catalog PDF (#695) in a process of its own, started by {@link PdfProcess}: a file that
 * uses up its memory ends this process and not the API. The PDF comes on the standard input, the answer goes to the
 * standard output. It is started without the environment of the API, so it knows no password or key.
 */
public final class PdfWorker {

    static final String PHOTOS = "photos";
    static final String PAGES = "pages";
    private static final int OK = 0;
    private static final int REFUSED = 1;
    /** Longest text or picture in an answer. */
    private static final int MAX_FIELD = 50 * 1024 * 1024;
    private static final int MAX_LIST = 10_000;

    /** The file was read and refused, with the code of the message. */
    static final class Refusal extends Exception {

        Refusal(String code) {
            super(code);
        }
    }

    private PdfWorker() {
    }

    public static void main(String[] args) throws IOException {
        var answer = new FileOutputStream(FileDescriptor.out);
        // A library that prints must not end up inside the answer.
        System.setOut(System.err);
        endFirst();
        // Pictures are written in memory: nothing of a seller's file touches the disk, and there may be no temporary folder.
        ImageIO.setUseCache(false);
        byte[] pdf = System.in.readAllBytes();
        try (DataOutputStream out = new DataOutputStream(new BufferedOutputStream(answer))) {
            if (PHOTOS.equals(args[0])) {
                writePhotos(out, pdf);
            } else {
                writePages(out, pdf);
            }
        }
    }

    /** When the container is out of memory, Linux ends this process and not the API. */
    private static void endFirst() {
        try {
            Files.writeString(Path.of("/proc/self/oom_score_adj"), "1000");
        } catch (IOException | RuntimeException e) {
            // Not on Linux: there is no such setting.
        }
    }

    // ------------------------------------------------------------------ the answer, written and read

    private static void writePhotos(DataOutputStream out, byte[] pdf) throws IOException {
        CatalogPdf.Found found;
        try {
            found = CatalogPdf.read(pdf);
        } catch (CatalogPdf.Refused e) {
            refuse(out, e.code());
            return;
        }
        out.writeByte(OK);
        out.writeInt(found.photos().size());
        for (CatalogPdf.Photo photo : found.photos()) {
            bytes(out, photo.jpeg());
            out.writeInt(photo.width());
            out.writeInt(photo.height());
            out.writeInt(photo.page());
            text(out, photo.pageText());
            out.writeBoolean(photo.onlyOneOnPage());
        }
        out.writeInt(found.skippedPages());
    }

    static CatalogPdf.Found readPhotos(DataInputStream in) throws IOException, Refusal {
        accepted(in);
        int size = size(in, MAX_LIST);
        List<CatalogPdf.Photo> photos = new ArrayList<>();
        for (int i = 0; i < size; i++) {
            photos.add(new CatalogPdf.Photo(bytes(in), in.readInt(), in.readInt(), in.readInt(), text(in),
                    in.readBoolean()));
        }
        return new CatalogPdf.Found(photos, in.readInt());
    }

    private static void writePages(DataOutputStream out, byte[] pdf) throws IOException {
        CatalogPages.Catalog catalog;
        try {
            catalog = CatalogPages.read(pdf);
        } catch (ApiException e) {
            refuse(out, e.code());
            return;
        }
        out.writeByte(OK);
        out.writeBoolean(catalog.title() != null);
        text(out, catalog.title() == null ? "" : catalog.title());
        out.writeInt(catalog.pages().size());
        for (CatalogPages.Page page : catalog.pages()) {
            out.writeInt(page.number());
            text(out, page.text());
            out.writeInt(page.photos().size());
            for (CatalogPages.Photo photo : page.photos()) {
                bytes(out, photo.jpeg());
                out.writeInt(photo.width());
                out.writeInt(photo.height());
                text(out, photo.label());
                text(out, photo.caption());
            }
        }
    }

    static CatalogPages.Catalog readPages(DataInputStream in) throws IOException, Refusal {
        accepted(in);
        boolean titled = in.readBoolean();
        String title = text(in);
        int size = size(in, MAX_LIST);
        List<CatalogPages.Page> pages = new ArrayList<>();
        for (int i = 0; i < size; i++) {
            int number = in.readInt();
            String words = text(in);
            int count = size(in, MAX_LIST);
            List<CatalogPages.Photo> photos = new ArrayList<>();
            for (int j = 0; j < count; j++) {
                photos.add(new CatalogPages.Photo(bytes(in), in.readInt(), in.readInt(), text(in), text(in)));
            }
            pages.add(new CatalogPages.Page(number, words, photos));
        }
        return new CatalogPages.Catalog(titled ? title : null, pages);
    }

    private static void refuse(DataOutputStream out, String code) throws IOException {
        out.writeByte(REFUSED);
        text(out, code);
    }

    private static void accepted(DataInputStream in) throws IOException, Refusal {
        if (in.readByte() != OK) {
            throw new Refusal(text(in));
        }
    }

    private static void bytes(DataOutputStream out, byte[] value) throws IOException {
        out.writeInt(value.length);
        out.write(value);
    }

    private static byte[] bytes(DataInputStream in) throws IOException {
        byte[] value = new byte[size(in, MAX_FIELD)];
        in.readFully(value);
        return value;
    }

    private static void text(DataOutputStream out, String value) throws IOException {
        bytes(out, value.getBytes(StandardCharsets.UTF_8));
    }

    private static String text(DataInputStream in) throws IOException {
        return new String(bytes(in), StandardCharsets.UTF_8);
    }

    private static int size(DataInputStream in, int max) throws IOException {
        int size = in.readInt();
        if (size < 0 || size > max) {
            throw new IOException("Not an answer of the PDF process");
        }
        return size;
    }
}
