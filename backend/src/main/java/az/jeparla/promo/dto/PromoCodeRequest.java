package az.jeparla.promo.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The customer's first and last name and mobile number; only Jeparla's admins see them. */
public record PromoCodeRequest(@NotBlank @Size(min = 3, max = 120) String name,
        @NotBlank @Size(max = 30) String phone) {
}
