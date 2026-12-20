package az.jeparla.campaign.dto;

import az.jeparla.campaign.Campaign;
import az.jeparla.campaign.CampaignKind;
import az.jeparla.campaign.CampaignStatus;
import az.jeparla.campaign.DiscountType;
import az.jeparla.campaign.FloorType;
import az.jeparla.common.dto.Decimal;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** A campaign in the merchant cabinet (#360); {@code status} is the one of today. */
@Schema(name = "Campaign")
public record CampaignDto(
        long id,
        String name,
        CampaignKind kind,
        DiscountType discountType,
        @Schema(example = "5.00") String discountValue,
        FloorType floorType,
        @Schema(example = "20.00") String floorValue,
        @Schema(format = "date") String startsOn,
        @Schema(format = "date") String endsOn,
        CampaignStatus status,
        List<Long> productIds,
        Instant createdAt) {

    public static CampaignDto of(Campaign campaign, LocalDate today) {
        return new CampaignDto(campaign.getId(), campaign.getName(), campaign.getKind(), campaign.getDiscountType(),
                Decimal.of(campaign.getDiscountValue()), campaign.getFloorType(), Decimal.of(campaign.getFloorValue()),
                campaign.getStartsOn().toString(), campaign.getEndsOn().toString(), campaign.statusOn(today),
                campaign.getProductIds().stream().sorted().toList(), campaign.getCreatedAt());
    }
}
