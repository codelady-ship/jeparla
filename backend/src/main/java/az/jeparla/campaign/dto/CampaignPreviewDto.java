package az.jeparla.campaign.dto;

import az.jeparla.common.dto.MoneyDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * The plan of a campaign before it is saved (#360), per variant and day, at today's seller prices and metal price.
 * The metal price of a later day is not known, so a later price may differ; it is never below that day's floor.
 */
@Schema(name = "CampaignPreview")
public record CampaignPreviewDto(List<Variant> variants) {

    /** {@code price}: the seller's price without the campaign; {@code floor}: today's lowest campaign price. */
    @Schema(name = "CampaignPreviewVariant")
    public record Variant(long productId, long variantId, String sku, @Schema(nullable = true) String size,
            MoneyDto price, @Schema(nullable = true) MoneyDto floor, List<Day> days) {
    }

    /** {@code atFloor}: the floor decided the price of this day, not the discount. */
    @Schema(name = "CampaignPreviewDay")
    public record Day(@Schema(format = "date") String date, MoneyDto price, boolean atFloor) {
    }
}
