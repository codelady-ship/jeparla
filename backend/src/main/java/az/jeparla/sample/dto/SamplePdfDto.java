package az.jeparla.sample.dto;

import java.util.List;

/** A catalog PDF as it was read. What the words mean is decided in the admin's browser, by the rules of the chat. */
public record SamplePdfDto(String title, List<Page> pages) {

    public record Page(int number, String text, List<Photo> photos) {
    }

    /**
     * @param key     to attach it with, like an uploaded photo; null when it is smaller than a product photo may be
     * @param label   the words printed on the photo
     * @param caption the words under it
     */
    public record Photo(String key, String sha256, int width, int height, String label, String caption) {
    }
}
