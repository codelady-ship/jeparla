package az.jeparla.promo.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The customer's code and, when an influencer sent the customer, the influencer's code. */
public record PromoEnterRequest(@NotBlank @Size(max = 30) String code, @Size(max = 30) String influencerCode) {
}
