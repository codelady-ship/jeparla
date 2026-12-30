package az.jeparla.sample;

import az.jeparla.common.i18n.LocalizedText;
import az.jeparla.product.FashionMaterial;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/** Rows of the sample tables (V102, V103, V106). */
public final class SampleRows {

    private SampleRows() {
    }

    /** What an import may set of a store. */
    public record StoreData(String slug, String name, String instagram, String whatsapp, String city, String address,
            SellerKind kind, String descriptionAz, String descriptionEn, String descriptionRu, String openingHours) {

        public LocalizedText description() {
            return descriptionAz == null ? null : LocalizedText.of(descriptionAz, descriptionEn, descriptionRu);
        }

        /** A package that names no hours leaves those of the page (#745). */
        StoreData keepingHoursOf(StoreData saved) {
            return openingHours != null ? this : new StoreData(slug, name, instagram, whatsapp, city, address, kind,
                    descriptionAz, descriptionEn, descriptionRu, saved.openingHours());
        }
    }

    public record StoreRow(long id, StoreData data, SampleStatus status, Instant linkExpiresAt, Long storeId,
            Instant claimedAt) {
    }

    /** What an import may set of a product; decimals have the scale of their column. */
    public record ProductData(String ref, String nameAz, String nameEn, String nameRu, String descriptionAz,
            String descriptionEn, String descriptionRu, Long categoryId, Metal metal, FashionMaterial material,
            Integer fineness, BigDecimal weightGrams, String size, BigDecimal price, String postUrl,
            LocalDate postDate) {

        public LocalizedText name() {
            return LocalizedText.of(nameAz, nameEn, nameRu);
        }

        public LocalizedText description() {
            return descriptionAz == null ? null : LocalizedText.of(descriptionAz, descriptionEn, descriptionRu);
        }
    }

    public record ProductRow(long id, long sampleStoreId, String categorySlug, ProductData data,
            SampleHidden hiddenBy) {
    }

    public record ImageRow(long id, long productId, int position, String sha256, String storageKey,
            String contentType, int width, int height, boolean aiGenerated, boolean handedOver, String skinMaskKey) {
    }

    public record VideoRow(long id, long productId, String sha256, String storageKey, String contentType,
            int durationMs, int width, int height, boolean aiGenerated, boolean handedOver) {
    }
}
