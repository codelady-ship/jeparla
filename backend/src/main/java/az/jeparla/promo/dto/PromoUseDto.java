package az.jeparla.promo.dto;

import java.time.Instant;

/** The customer's own use of the code; a null time: that side has not confirmed yet. */
public record PromoUseDto(long storeId, String storeName, String storeSlug, int percent, Instant customerConfirmedAt,
        Instant storeConfirmedAt) {
}
