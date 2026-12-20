package az.jeparla.promo.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The customer's first and last name and mobile number; only Jeparla's admins see them. */
public record PromoCodeRequest(@NotBlank @Size(min = 3, max = 120) String name,
        @NotBlank @Size(max = 30) String phone) {

    /** The length counts without the spaces around the name, as in the database (V82). */
    public PromoCodeRequest {
        name = name == null ? null : name.strip();
    }

    @Override
    public String toString() {
        return "PromoCodeRequest[name=***, phone=***]";
    }
}
