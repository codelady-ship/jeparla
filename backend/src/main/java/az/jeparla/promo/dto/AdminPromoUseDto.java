package az.jeparla.promo.dto;

import java.time.Instant;

/** One sale with a promo code. Name and phone are null after the customer deleted the account. */
public record AdminPromoUseDto(long id, String code, String customerName, String customerPhone, long storeId,
        String storeName, int percent, String influencerName, String influencerCode, Instant storeConfirmedAt,
        Instant customerConfirmedAt, Instant createdAt) {
}
