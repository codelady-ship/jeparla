package az.jeparla.store.dto;

import az.jeparla.product.FashionMaterial;
import az.jeparla.product.Metal;
import az.jeparla.verification.dto.VerificationDto;
import com.fasterxml.jackson.annotation.JsonInclude;
import az.jeparla.store.SellerKind;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * A store in lists ({@code StoreSummary} in frontend/src/types/api.ts).
 *
 * @param productCount listed products of the store (public, in a visible category)
 * @param openingHours schema.org openingHours for "open now" on the card (#116), empty when not filled in
 * @param geo          the store's public map point for "open in map" on the card (#116), or null when not set
 */
@Schema(name = "StoreSummary",
        requiredProperties = {"id", "slug", "name", "city", "logoUrl", "verification", "productCount",
                "sellerKind", "openingHours", "geo"})
public record StoreSummaryDto(
        long id,
        String slug,
        @Schema(description = "Proper name, the same in every language") String name,
        String city,
        @Schema(nullable = true) String logoUrl,
        VerificationDto verification,
        long productCount,
        @Schema(description = "What the store sells (#128): PRECIOUS (gold, silver, platinum, diamonds), FASHION "
                + "(bijouterie and handmade, not precious metal) or MIXED (both); the page tells the buyer")
        SellerKind sellerKind,
        @Schema(description = "schema.org openingHours", example = "Mo-Sa 10:00-20:00") String openingHours,
        @Schema(nullable = true) StoreDto.GeoDto geo,
        @Schema(description = "Kilometres from the near point, 0.1 km; only with ?near=", example = "2.4")
        @JsonInclude(JsonInclude.Include.NON_NULL) String distanceKm,
        @Schema(description = "What the store says it buys and repairs (V81), with the repair contact; left out "
                + "when none", nullable = true)
        @JsonInclude(JsonInclude.Include.NON_NULL) JewelerServicesDto jewelerServices,
        @Schema(description = "Materials of the listed bijouterie, for the store's label (#639); left out when "
                + "there is none", nullable = true)
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<FashionMaterial> materials,
        @Schema(description = "Metals of the listed products of a PRECIOUS store, for its label (#741); left out when "
                + "there is none", nullable = true)
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<Metal> metals,
        @Schema(description = "Other cities where the store has a branch (#485), for the city filter; left out when "
                + "there is none", nullable = true)
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<String> branchCities) {
}
