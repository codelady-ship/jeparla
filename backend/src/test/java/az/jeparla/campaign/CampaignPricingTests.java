package az.jeparla.campaign;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.campaign.CampaignPricing.Price;
import az.jeparla.campaign.CampaignPricing.Terms;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** The campaign arithmetic (#360), without a database. */
class CampaignPricingTests {

    private static final LocalDate START = LocalDate.parse("2026-12-20");

    private static BigDecimal d(String value) {
        return new BigDecimal(value);
    }

    private static Terms terms(CampaignKind kind, DiscountType discount, String value, FloorType floor,
            String floorValue) {
        return new Terms(kind, discount, d(value), floor, d(floorValue), START, START.plusDays(9));
    }

    private static Price on(Terms terms, int day, String base, String metal, String minimum) {
        return CampaignPricing.price(terms, d(base), metal == null ? null : d(metal),
                minimum == null ? null : d(minimum), START.plusDays(day));
    }

    @Test
    void aSpecialDiscountIsTheSameEveryDayAndOnlyInsideItsDates() {
        Terms percent = terms(CampaignKind.SPECIAL, DiscountType.PERCENT, "10", FloorType.FIXED, "100");
        assertThat(on(percent, -1, "850.00", null, null).amount()).isEqualByComparingTo("850.00");
        assertThat(on(percent, 0, "850.00", null, null).amount()).isEqualByComparingTo("765.00");
        assertThat(on(percent, 9, "850.00", null, null).amount()).isEqualByComparingTo("765.00");
        assertThat(on(percent, 10, "850.00", null, null).amount()).isEqualByComparingTo("850.00");
        Terms amount = terms(CampaignKind.HOLIDAY, DiscountType.AMOUNT, "50.50", FloorType.FIXED, "100");
        assertThat(on(amount, 3, "850.00", null, null).amount()).isEqualByComparingTo("799.50");
    }

    @Test
    void aDailyDecreaseGrowsUntilTheFloor() {
        Terms daily = terms(CampaignKind.DAILY_DECREASE, DiscountType.PERCENT, "5", FloorType.METAL_PERCENT, "20");
        assertThat(on(daily, 0, "1000.00", "700", null)).isEqualTo(new Price(d("950.00"), d("840.00"), false));
        assertThat(on(daily, 2, "1000.00", "700", null).amount()).isEqualByComparingTo("850.00");
        assertThat(on(daily, 3, "1000.00", "700", null)).isEqualTo(new Price(d("840.00"), d("840.00"), true));
        // The metal is dearer: so is the floor.
        assertThat(on(daily, 3, "1000.00", "750", null).amount()).isEqualByComparingTo("900.00");
    }

    @Test
    void theFloorIsNeverBrokenAndThePriceNeverRaised() {
        Terms deep = terms(CampaignKind.SPECIAL, DiscountType.PERCENT, "90", FloorType.METAL_PERCENT, "0");
        // Rounded up: 333.331 would be under the metal value at 333.33.
        assertThat(on(deep, 0, "500.00", "333.331", null).amount()).isEqualByComparingTo("333.34");
        // The seller's own minimum counts too.
        assertThat(on(deep, 0, "500.00", "333.331", "400.00").amount()).isEqualByComparingTo("400.00");
        // Already under the floor: left as it is.
        assertThat(on(deep, 0, "300.00", "333.331", null).amount()).isEqualByComparingTo("300.00");
        // No metal value: the floor is not known, so no discount.
        assertThat(on(deep, 0, "500.00", null, null).amount()).isEqualByComparingTo("500.00");
        // A discount above the whole price ends at the floor.
        Terms amount = terms(CampaignKind.SPECIAL, DiscountType.AMOUNT, "900", FloorType.FIXED, "80");
        assertThat(on(amount, 0, "500.00", null, null).amount()).isEqualByComparingTo("80.00");
    }
}
