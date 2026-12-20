package az.jeparla.promo.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

/** The store the customer bought from. */
public record PromoConfirmRequest(@NotNull @Positive Long storeId) {
}
