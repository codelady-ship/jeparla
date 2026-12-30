package az.jeparla.sample.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.product.FashionMaterial;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import java.util.List;

/**
 * What the chat of a take-over link starts with: the store's own public data and its number, masked.
 *
 * @param products every product the link brings, also those that are not on the page (#735)
 */
public record SampleInviteDto(String slug, String name, SellerKind sellerKind, String city, String address,
        String whatsapp, long productCount, List<Product> products) {

    /**
     * A value that is not known is null.
     *
     * @param categorySlug null also for a category with others under it: the chat asks which of them it is
     * @param image    its first photo on the page, or null
     * @param ownPhoto a photo of the store itself, not given to another store yet, is among them; without one the chat asks for it
     */
    public record Product(String ref, LocalizedTextDto name, String categorySlug, Metal metal, FashionMaterial material,
            Integer fineness, String weightGrams, String size, MoneyDto price, SampleStoreDto.Image image, boolean ownPhoto) {
    }
}
