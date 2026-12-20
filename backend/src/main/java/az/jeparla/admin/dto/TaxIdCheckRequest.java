package az.jeparla.admin.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The VOEN the admin looked up and confirms (#478): 409 when the seller has changed it again meanwhile. */
public record TaxIdCheckRequest(@NotBlank @Size(max = 20) String taxId) {
}
