package az.jeparla.interest.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/**
 * Interest in one product of the seller's store in the window (#359). Counts only, no buyer identity.
 *
 * @param favorites      saves to favorites made in the window that are still saved
 * @param cartAdds       products put in a cart in the window that are still there
 * @param contactClicks  WhatsApp clicks in the window (counted per day in Asia/Baku)
 * @param priceAlerts    price targets set in the window that are still set
 * @param lastActivityAt the newest of these in the window; a click counts at the start of its day
 */
@Schema(name = "InterestProduct", requiredProperties = {"productId", "slug", "name", "imageUrl", "favorites",
        "cartAdds", "contactClicks", "priceAlerts", "lastActivityAt"})
public record InterestProductDto(long productId, String slug, LocalizedTextDto name,
        @Schema(nullable = true) String imageUrl, long favorites, long cartAdds, long contactClicks, long priceAlerts,
        @Schema(nullable = true) Instant lastActivityAt) {
}
