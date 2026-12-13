package az.jeparla.pricealert.dto;

import az.jeparla.common.dto.MoneyDto;
import az.jeparla.product.dto.ProductSummaryDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/**
 * A price target of the signed-in buyer (#359). {@code product.priceFrom} is today's cheapest price;
 * {@code notifiedAt} is when the target was reached and the buyer told, null while it waits.
 */
@Schema(name = "PriceAlert", requiredProperties = {"product", "target", "createdAt", "notifiedAt"})
public record PriceAlertDto(ProductSummaryDto product, MoneyDto target, Instant createdAt,
        @Schema(nullable = true) Instant notifiedAt) {
}
