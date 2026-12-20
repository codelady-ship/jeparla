package az.jeparla.promo.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The influencer's name; Jeparla makes the code. */
public record InfluencerRequest(@NotBlank @Size(min = 2, max = 120) String name) {
}
