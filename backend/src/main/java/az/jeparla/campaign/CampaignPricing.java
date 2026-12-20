package az.jeparla.campaign;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Campaign price (#360), BigDecimal only:
 *
 * <pre>
 *   discount = base x value / 100  or  value AZN      (DAILY_DECREASE: times the day of the campaign, first day = 1)
 *   floor    = metal value x (1 + floor / 100)  or  floor AZN, and at least the seller's own minimum price
 *   price    = max(floor, base - discount)
 * </pre>
 *
 * The floor is rounded up to the cent and the price half up, so the price is never below the floor. A campaign only
 * lowers prices: when the seller's price is already at or below the floor, it stays as it is. Without a metal value a
 * METAL_PERCENT floor is unknown, and the price is not lowered.
 */
public final class CampaignPricing {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal THOUSAND = BigDecimal.valueOf(1000);

    private CampaignPricing() {
    }

    /** What the seller chose. */
    public record Terms(CampaignKind kind, DiscountType discountType, BigDecimal discountValue, FloorType floorType,
            BigDecimal floorValue, LocalDate startsOn, LocalDate endsOn) {

        public boolean covers(LocalDate day) {
            return !day.isBefore(startsOn) && !day.isAfter(endsOn);
        }
    }

    /**
     * @param amount  the campaign price
     * @param floor   the limit used; null when it is unknown
     * @param atFloor the floor decided the price (the discount would have gone lower)
     */
    public record Price(BigDecimal amount, BigDecimal floor, boolean atFloor) {
    }

    /** weight x fineness / 1000 x gram price of the pure metal; null when an input is missing. */
    public static BigDecimal metalValue(BigDecimal weightGrams, Integer fineness, BigDecimal pureGramPrice) {
        if (weightGrams == null || fineness == null || pureGramPrice == null) {
            return null;
        }
        return weightGrams.multiply(BigDecimal.valueOf(fineness)).divide(THOUSAND).multiply(pureGramPrice);
    }

    /** The price on {@code day}; the seller's price on a day the campaign does not cover. */
    public static Price price(Terms terms, BigDecimal base, BigDecimal metalValue, BigDecimal sellerMinimum,
            LocalDate day) {
        BigDecimal floor = floor(terms, metalValue, sellerMinimum);
        if (floor == null || !terms.covers(day)) {
            return new Price(base, floor, false);
        }
        BigDecimal steps = terms.kind() == CampaignKind.DAILY_DECREASE
                ? BigDecimal.valueOf(ChronoUnit.DAYS.between(terms.startsOn(), day) + 1)
                : BigDecimal.ONE;
        BigDecimal value = terms.discountValue().multiply(steps);
        BigDecimal discount = terms.discountType() == DiscountType.PERCENT
                ? base.multiply(value).divide(HUNDRED)
                : value;
        BigDecimal discounted = base.subtract(discount).setScale(2, RoundingMode.HALF_UP);
        if (discounted.compareTo(floor) >= 0) {
            return new Price(discounted, floor, false);
        }
        return new Price(floor.min(base), floor, true);
    }

    private static BigDecimal floor(Terms terms, BigDecimal metalValue, BigDecimal sellerMinimum) {
        BigDecimal floor;
        if (terms.floorType() == FloorType.FIXED) {
            floor = terms.floorValue();
        } else if (metalValue == null) {
            return null;
        } else {
            floor = metalValue.multiply(HUNDRED.add(terms.floorValue())).divide(HUNDRED);
        }
        if (sellerMinimum != null) {
            floor = floor.max(sellerMinimum);
        }
        return floor.setScale(2, RoundingMode.CEILING);
    }
}
