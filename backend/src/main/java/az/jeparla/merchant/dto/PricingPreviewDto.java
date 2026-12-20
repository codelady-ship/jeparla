package az.jeparla.merchant.dto;

import az.jeparla.common.dto.MoneyDto;
import az.jeparla.pricing.PricingEngine;
import az.jeparla.product.Metal;
import az.jeparla.product.PricingMode;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/** What a price rule would give today (#360), in the order of the request; nothing is saved. */
@Schema(name = "PricingPreview")
public record PricingPreviewDto(List<Product> products) {

    /** {@code ok} false: the product stays as it is, {@code message} says why in the language of the request. */
    @Schema(name = "PricingPreviewProduct")
    public record Product(long id, boolean ok, @Schema(nullable = true) String code,
            @Schema(nullable = true) String message, List<Variant> variants) {
    }

    /**
     * @param pricingMode  the mode now; FIXED means this price would become metal-linked
     * @param current      the seller's price now, without a campaign
     * @param metalValue   with {@code labor}, {@code stone} and {@code markup} the parts of the new price
     * @param clamped      the limit that decided the price, or null
     * @param price        the new price
     */
    @Schema(name = "PricingPreviewVariant")
    public record Variant(long id, String sku, @Schema(nullable = true) String size, String weightGrams, Metal metal,
            int fineness, PricingMode pricingMode, MoneyDto gramPrice, @Schema(format = "date") String quoteDate,
            MoneyDto current, MoneyDto metalValue, MoneyDto labor, MoneyDto stone, MoneyDto markup,
            String markupPercent, @Schema(nullable = true) String minPrice, @Schema(nullable = true) String maxPrice,
            @Schema(nullable = true) PricingEngine.Clamp clamped, MoneyDto price) {
    }
}
