package az.jeparla.store.dto;

import az.jeparla.store.Store;
import az.jeparla.verification.dto.VerificationDto;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;

/** The store on a product card ({@code Pick<StoreSummary, "id" | "slug" | "name" | "city" | "verification">}). */
@Schema(name = "ProductStore", requiredProperties = {"id", "slug", "name", "city", "verification"})
public record StoreRefDto(long id, String slug, String name, String city, VerificationDto verification,
        @Schema(description = "An invented store of the demo showcase (#320): shown with a demo badge, not "
                + "contactable; left out for real stores")
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean demo) {

    public static StoreRefDto of(Store store) {
        return new StoreRefDto(store.getId(), store.getSlug(), store.getName(), store.getCity(),
                StoreDtos.verification(store), store.isDemo());
    }
}
