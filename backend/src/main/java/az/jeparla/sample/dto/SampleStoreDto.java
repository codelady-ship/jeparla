package az.jeparla.sample.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.product.Metal;
import az.jeparla.product.FashionMaterial;
import az.jeparla.store.SellerKind;
import az.jeparla.product.dto.ProductVideoDto;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.LocalDate;
import java.util.List;

/**
 * A public page prepared before its store joined. A value the store has not given is null; nothing is estimated.
 *
 * @param whatsapp the number of the store's public Instagram page, or null: buyers write to the store itself
 * @param joined   an approved store took the page over: these are the products it has not finished yet
 * @param openingHours as the store announces them ("Mo-Sa 10:00-18:00", or only the time); left out when not known
 */
public record SampleStoreDto(String slug, String name, String city, String address, String instagram,
        String instagramUrl, String whatsapp, SellerKind sellerKind, LocalizedTextDto description, boolean joined,
        List<Product> products, @JsonInclude(JsonInclude.Include.NON_NULL) String openingHours) {

    /**
     * @param ref  the product's number on the page
     * @param postUrl the Instagram post the values come from
     * @param video the product's clip, or null
     * @param postDate its date: the price is of that day
     */
    public record Product(String ref, LocalizedTextDto name, LocalizedTextDto description, String categorySlug,
            Metal metal, FashionMaterial material, Integer fineness, String weightGrams, String size, MoneyDto price,
            String postUrl, LocalDate postDate, List<Image> images, ProductVideoDto video) {
    }

    /** @param skinMask where the model's skin is (#672), for the skin tone slider; left out without one */
    public record Image(String url, int width, int height,
            @JsonInclude(JsonInclude.Include.NON_NULL) String skinMask) {
    }
}
