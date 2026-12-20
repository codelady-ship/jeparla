package az.jeparla.promo.dto;

import java.time.Instant;

/** One code used in the own store; the customer is not named. */
public record MerchantPromoUseDto(long id, String code, int percent, String influencerCode,
        Instant storeConfirmedAt, Instant customerConfirmedAt) {
}
