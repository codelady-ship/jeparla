package az.jeparla.sample.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * A package of sample stores (#646), read from its CSV files in the admin's browser. The values are the raw text of
 * the cells: the service reads them and answers what is wrong per store and product, so one bad cell does not stop
 * the rest. Files are only named by their SHA-256; those the server does not have are uploaded afterwards.
 *
 * @param dryRun   only answer what would change
 * @param ownFiles the admin's own files of the store (#646): what they do not say, the Instagram page and the category
 *                 included, stays unknown, and a price needs no post it was seen in
 * @param undo     puts a page back: a product that waits for a photo loses those the undone import gave it (#738)
 */
public record SampleImportRequest(boolean dryRun, Boolean ownFiles, Boolean undo,
        @NotNull @Size(min = 1, max = 100) List<@NotNull @Valid Store> stores) {

    public boolean lenient() {
        return Boolean.TRUE.equals(ownFiles);
    }

    public boolean undoing() {
        return Boolean.TRUE.equals(undo);
    }

    /**
     * One line of stores.csv with its products.
     *
     * @param waiting numbers of the products that wait for a photo: one that is on the page already is hidden. A line of
     *                {@code products} with such a number may come without photos: its values are kept off the page, for
     *                the store itself (#735)
     * @param openingHours as the store announces them; null keeps what the page has
     */
    public record Store(String slug, String name, String instagram, String whatsapp, String city, String address,
            String kind, String descriptionAz, String descriptionEn, String descriptionRu,
            @NotNull @Size(max = 60) List<@NotNull @Valid Product> products,
            @Size(max = 60) List<@NotNull @Size(max = 20) String> waiting, String openingHours) {

        public Set<String> waitingRefs() {
            return waiting == null ? Set.of() : waiting.stream().map(String::strip).collect(Collectors.toSet());
        }
    }

    /** One line of products.csv. */
    public record Product(String ref, String nameAz, String nameEn, String nameRu, String descriptionAz,
            String descriptionEn, String descriptionRu, String category, String metal, String material, String fineness,
            String weightGrams, String size, String price, String postUrl, String postDate,
            @NotNull @Size(max = 8) List<@NotNull @Valid Image> images, @Valid Video video) {
    }

    /** The product's clip; {@code aiGenerated} when it shows a photo made with AI. */
    public record Video(@NotNull @Size(max = 64) String sha256, boolean aiGenerated) {
    }

    /** One photo of the product, in the order of the package. */
    public record Image(@NotNull @Size(max = 64) String sha256, boolean aiGenerated) {
    }
}
