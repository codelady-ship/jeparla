package az.jeparla.campaign.dto;

import az.jeparla.campaign.CampaignKind;
import az.jeparla.campaign.CampaignPricing;
import az.jeparla.campaign.DiscountType;
import az.jeparla.campaign.FloorType;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * A campaign as the seller sends it (#360).
 *
 * @param discountValue percent (at most 90) or AZN; for DAILY_DECREASE the step added every day
 * @param floorValue    METAL_PERCENT: percent over the metal value; FIXED: the lowest price in AZN
 * @param startsOn      first day, today or later (Asia/Baku)
 * @param endsOn        last day, included; at most 90 days in all
 */
public record CampaignRequest(
        @NotBlank @Size(max = 80) String name,
        @NotNull CampaignKind kind,
        @NotNull DiscountType discountType,
        @NotNull @Positive @Digits(integer = 8, fraction = 2) BigDecimal discountValue,
        @NotNull FloorType floorType,
        @NotNull @PositiveOrZero @Digits(integer = 8, fraction = 2) BigDecimal floorValue,
        @NotNull LocalDate startsOn,
        @NotNull LocalDate endsOn,
        @NotEmpty @Size(max = 100) List<@NotNull @Positive Long> productIds) {

    public CampaignPricing.Terms terms() {
        return new CampaignPricing.Terms(kind, discountType, discountValue, floorType, floorValue, startsOn, endsOn);
    }
}
