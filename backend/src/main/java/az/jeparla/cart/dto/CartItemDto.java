package az.jeparla.cart.dto;

import az.jeparla.common.dto.MoneyDto;
import az.jeparla.product.dto.ProductSummaryDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/**
 * A product in the signed-in buyer's cart (#359). {@code product.priceFrom} is today's price (the cheapest live
 * variant); {@code savedPrice} is what it cost when it was added, null when unknown (never a fake zero). Nothing is
 * reserved: the price may change.
 */
@Schema(name = "CartItem", requiredProperties = {"product", "addedAt"})
public record CartItemDto(ProductSummaryDto product, Instant addedAt, @Schema(nullable = true) MoneyDto savedPrice) {
}
