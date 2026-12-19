package az.jeparla.merchant.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

/**
 * The metal-linked price rule for up to {@value BulkStatusRequest#MAX_IDS} own products (#360). A missing value keeps
 * what each product has; at least one is required.
 *
 * @param markupPercent   the store's percentage over metal, labour and stones
 * @param minBelowPercent the lowest price, this many percent under the price of the rule today
 * @param maxAbovePercent the highest price, this many percent over it
 * @param linkFixed       also link products with a FIXED price to the metal (labour and stones 0); off by default
 */
public record PriceRuleRequest(
        @NotEmpty @Size(max = BulkStatusRequest.MAX_IDS) List<@NotNull @Positive Long> ids,
        @PositiveOrZero @Digits(integer = 3, fraction = 2) BigDecimal markupPercent,
        @PositiveOrZero @DecimalMax("90") @Digits(integer = 2, fraction = 2) BigDecimal minBelowPercent,
        @PositiveOrZero @DecimalMax("500") @Digits(integer = 3, fraction = 2) BigDecimal maxAbovePercent,
        Boolean linkFixed) {

    public boolean linksFixed() {
        return Boolean.TRUE.equals(linkFixed);
    }
}
