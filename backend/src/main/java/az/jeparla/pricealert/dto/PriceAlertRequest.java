package az.jeparla.pricealert.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/**
 * {@code PUT /api/v1/price-alerts/{productId}} (#359): notify me when the cheapest price is at or below this.
 *
 * @param amount   decimal string above zero, at most 10 integer digits and 2 decimals (NUMERIC(12,2))
 * @param currency AZN, the currency of the catalog prices
 */
@Schema(name = "PriceAlertRequest", requiredProperties = {"amount", "currency"})
public record PriceAlertRequest(
        @NotNull @Pattern(regexp = "^\\d{1,10}(\\.\\d{1,2})?$") String amount,
        @NotNull @Pattern(regexp = "^AZN$") @Schema(allowableValues = "AZN") String currency) {
}
