package az.jeparla.interest.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * {@code GET /api/v1/merchant/store/interest} (#359): the seller's own store in the last {@code days} days (today
 * included, Asia/Baku). {@code products} are those with any interest, most first, at most 100; {@code totals} count
 * every product.
 */
@Schema(name = "MerchantInterest", requiredProperties = {"days", "totals", "products"})
public record MerchantInterestDto(int days, InterestTotalsDto totals, List<InterestProductDto> products) {
}
