package az.jeparla.promo.dto;

/**
 * Promo code customers of one store. Only {@code confirmed} (both sides) counts as a customer; the one-sided numbers
 * are shown next to it. {@code viaInfluencer} is the part of {@code confirmed} an influencer sent.
 */
public record PromoReportRowDto(long storeId, String storeName, long confirmed, long storeOnly, long customerOnly,
        long viaInfluencer) {
}
