package az.jeparla.promo.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The mobile number an admin frees for a new promo code (#696). */
public record PromoPhoneRequest(@NotBlank @Size(max = 30) String phone) {

    @Override
    public String toString() {
        return "PromoPhoneRequest[phone=***]";
    }
}
