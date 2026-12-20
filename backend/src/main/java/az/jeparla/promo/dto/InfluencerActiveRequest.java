package az.jeparla.promo.dto;

import jakarta.validation.constraints.NotNull;

/** Whether stores can still enter the influencer's code. */
public record InfluencerActiveRequest(@NotNull Boolean active) {
}
