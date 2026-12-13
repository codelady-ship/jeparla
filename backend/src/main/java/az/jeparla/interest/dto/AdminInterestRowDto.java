package az.jeparla.interest.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/** One product of any store in the admin interest panel (#359); counts as in {@link InterestProductDto}. */
@Schema(name = "AdminInterestRow", requiredProperties = {"store", "productId", "slug", "name", "imageUrl",
        "favorites", "cartAdds", "contactClicks", "priceAlerts", "lastActivityAt"})
public record AdminInterestRowDto(StoreRef store, long productId, String slug, LocalizedTextDto name,
        @Schema(nullable = true) String imageUrl, long favorites, long cartAdds, long contactClicks, long priceAlerts,
        @Schema(nullable = true) Instant lastActivityAt) {

    @Schema(name = "AdminInterestStore", requiredProperties = {"id", "name", "slug"})
    public record StoreRef(long id, String name, String slug) {
    }
}
