package az.jeparla.interest.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/** Counts of the window over all products of the store (#359). */
@Schema(name = "InterestTotals", requiredProperties = {"favorites", "cartAdds", "contactClicks", "priceAlerts"})
public record InterestTotalsDto(long favorites, long cartAdds, long contactClicks, long priceAlerts) {
}
