package az.jeparla.sample.dto;

import az.jeparla.store.SellerKind;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** One sample store by hand; its products come with an import under the same slug. */
public record SampleStoreRequest(
        @NotBlank @Size(min = 2, max = 80) String name,
        @NotBlank @Size(max = 200) String instagram,
        @Size(max = 32) String whatsapp,
        @Size(max = 60) String city,
        @Size(max = 200) String address,
        @NotNull SellerKind kind) {
}
