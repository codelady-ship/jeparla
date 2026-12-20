package az.jeparla.promo.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** The discount the store gives for a promo code, in percent, and whether it takes codes now. */
public record PromoSettingsRequest(@NotNull @Min(1) @Max(90) Integer percent, @NotNull Boolean enabled) {
}
