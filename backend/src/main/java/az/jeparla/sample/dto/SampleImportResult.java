package az.jeparla.sample.dto;

import java.util.List;

/** What an import changed, or would change, store by store. A store with errors is left as it was. */
public record SampleImportResult(boolean dryRun, List<Store> stores) {

    public enum State {
        NEW,
        CHANGED,
        SAME,
        /** The store has joined: its page is its own now. */
        CLAIMED,
        FAILED
    }

    /**
     * @param productsNew     products the server did not have
     * @param productsChanged products with another text, value or photo
     * @param productsHidden  products of the page that wait for a photo again
     * @param photosToUpload  photos the server does not have yet
     * @param videosToUpload  the same for videos
     * @param missing         after a real import: which files to upload, and where they belong
     */
    public record Store(String slug, String name, State state, int products, int productsNew, int productsChanged,
            int productsHidden, int photosToUpload, int videosToUpload, Gaps gaps, List<Problem> errors, List<MissingImage> missing,
            List<MissingVideo> missingVideos) {
    }

    /** Products without a value: the page says "ask the store". Not errors. */
    public record Gaps(int metal, int fineness, int weight, int price) {
    }

    /**
     * @param ref   the product, or null for the store's own line
     * @param field the column
     * @param code  required, tooLong, invalid, unknown, taken or duplicate
     */
    public record Problem(String ref, String field, String code) {
    }

    public record MissingImage(long productId, String sha256, int position, boolean aiGenerated) {
    }

    public record MissingVideo(long productId, String sha256, boolean aiGenerated) {
    }
}
