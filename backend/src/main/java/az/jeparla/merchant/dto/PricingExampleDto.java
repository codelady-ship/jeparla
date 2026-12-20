package az.jeparla.merchant.dto;

import az.jeparla.common.dto.MoneyDto;
import az.jeparla.product.Metal;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * How the store's percentage works, computed from the metal price in use (#360): {@code metalValue} is weight x
 * fineness / 1000 x {@code gramPrice}, {@code price} adds the percentage.
 */
@Schema(name = "PricingExample")
public record PricingExampleDto(
        Metal metal,
        @Schema(example = "585") int fineness,
        @Schema(example = "3.000") String weightGrams,
        @Schema(description = "Pure metal, per gram") MoneyDto gramPrice,
        @Schema(format = "date") String quoteDate,
        @Schema(example = "20.00") String markupPercent,
        MoneyDto metalValue,
        MoneyDto markup,
        MoneyDto price) {
}
