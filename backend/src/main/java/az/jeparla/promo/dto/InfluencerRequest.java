package az.jeparla.promo.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The influencer's name; Jeparla makes the code. */
public record InfluencerRequest(@NotBlank @Size(min = 2, max = 120) String name) {

    /** The length counts without the spaces around the name, as in the database (V82). */
    public InfluencerRequest {
        name = name == null ? null : name.strip();
    }
}
