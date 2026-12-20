package az.jeparla.campaign;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.pricing.MetalPriceJob;
import az.jeparla.pricing.MetalPriceJob.Trigger;
import az.jeparla.pricing.QuoteSource;
import az.jeparla.product.Metal;
import az.jeparla.support.MetalPriceJobTest;
import az.jeparla.support.MetalPriceJobTest.MutableClock;
import az.jeparla.support.MetalPriceJobTestSupport;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Campaign prices day by day on PostgreSQL (#360): the floor holds when gold moves, every change has its reason. */
@MetalPriceJobTest
class CampaignJobTests {

    @Autowired
    private CampaignJob job;

    @Autowired
    private MetalPriceJob metalJob;

    @Autowired
    private MetalPriceJobTestSupport db;

    @Autowired
    private MutableClock clock;

    @BeforeEach
    void clean() {
        db.clean();
        clock.setBaku("2026-11-06", "00:05");
        db.quote(Metal.GOLD, "2026-11-05", "6800.0000", QuoteSource.CBAR);
    }

    /** 5 percent a day from 06.11 to 12.11, at least the metal value plus {@code floorPercent}. */
    private long campaign(long variantId, String floorPercent) {
        long id = db.jdbc().queryForObject("""
                INSERT INTO campaigns (store_id, name, kind, discount_type, discount_value, floor_type, floor_value,
                                       starts_on, ends_on)
                SELECT store_id, 'Test', 'DAILY_DECREASE', 'PERCENT', 5, 'METAL_PERCENT', ?::numeric,
                       DATE '2026-11-06', DATE '2026-11-12'
                FROM product_variants WHERE id = ? RETURNING id
                """, Long.class, floorPercent, variantId);
        db.jdbc().update("INSERT INTO campaign_products (campaign_id, product_id)"
                + " SELECT ?, product_id FROM product_variants WHERE id = ?", id, variantId);
        return id;
    }

    private BigDecimal basePrice(long variantId) {
        return db.jdbc().queryForObject("SELECT base_price FROM product_variants WHERE id = ?", BigDecimal.class,
                variantId);
    }

    /** Metal value of the variant at the newest quote, plus the percent, rounded up to the cent. */
    private BigDecimal floor(long variantId, String percent) {
        BigDecimal exact = db.jdbc().queryForObject("""
                SELECT v.weight_grams * f.value / 1000.0 * (1 + ?::numeric / 100)
                       * (SELECT price_per_gram FROM metal_price_snapshots ORDER BY quote_date DESC LIMIT 1)
                FROM product_variants v JOIN finenesses f ON f.id = v.fineness_id WHERE v.id = ?
                """, BigDecimal.class, percent, variantId);
        return exact.setScale(2, RoundingMode.CEILING);
    }

    private List<String> reasons(long variantId) {
        return db.jdbc().queryForList("SELECT reason FROM price_history WHERE variant_id = ? ORDER BY id",
                String.class, variantId);
    }

    @Test
    void theMetalLinkedPriceFallsToTheFloorFollowsGoldAndComesBack() {
        long variant = db.metalLinkedVariant(Metal.GOLD, 585, "3.250", "100.00", "15", "25", "0", "10", null, null);
        metalJob.repriceLocked(Trigger.INTERNAL).orElseThrow();
        BigDecimal seller = db.price(variant);
        long campaign = campaign(variant, "10");

        job.run();
        assertThat(basePrice(variant)).isEqualByComparingTo(seller);
        assertThat(db.price(variant)).isEqualByComparingTo(
                seller.multiply(new BigDecimal("0.95")).setScale(2, RoundingMode.HALF_UP));
        long rows = db.historyRows(variant);
        job.run();
        assertThat(db.historyRows(variant)).as("a second run the same day writes nothing").isEqualTo(rows);

        clock.setBaku("2026-11-10", "00:05");
        job.run();
        BigDecimal oldFloor = floor(variant, "10");
        assertThat(db.price(variant)).isEqualByComparingTo(oldFloor);

        // Gold is dearer: the seller's price and the floor rise in one step, with the metal as the reason.
        db.quote(Metal.GOLD, "2026-11-10", "7200.0000", QuoteSource.CBAR);
        metalJob.repriceLocked(Trigger.INTERNAL).orElseThrow();
        assertThat(basePrice(variant)).isGreaterThan(seller);
        assertThat(floor(variant, "10")).isGreaterThan(oldFloor);
        assertThat(db.price(variant)).isEqualByComparingTo(floor(variant, "10"));
        assertThat(reasons(variant)).containsExactly("METAL_PRICE", "CAMPAIGN", "CAMPAIGN", "METAL_PRICE");

        BigDecimal newSeller = basePrice(variant);
        clock.setBaku("2026-11-13", "00:05");
        job.run();
        assertThat(db.price(variant)).isEqualByComparingTo(newSeller);
        assertThat(basePrice(variant)).isNull();
        assertThat(db.count("SELECT count(*) FROM price_history WHERE variant_id = ? AND campaign_id = ?", variant,
                campaign)).isEqualTo(3);
    }

    @Test
    void anAdminDecisionIsNotHeldUpAndADeferredOneIsCaughtUpWithinTheHour() {
        long variant = db.metalLinkedVariant(Metal.GOLD, 585, "3.250", "100.00", "15", "25", "0", "10", null, null);
        job.run();
        BigDecimal before = db.price(variant);
        assertThat(metalJob.repriceLocked(Trigger.ADMIN)).as("the lock is free right after the run").isPresent();

        // The admin's quote is stored, but its repricing was deferred: the next hourly run applies it.
        db.quote(Metal.GOLD, "2026-11-06", "7200.0000", QuoteSource.ADMIN);
        job.run();
        assertThat(db.price(variant)).isGreaterThan(before);
        assertThat(reasons(variant)).containsExactly("METAL_PRICE", "METAL_PRICE");
    }

    @Test
    void theFloorOfAFixedPriceFollowsGoldToo() {
        long variant = db.fixedVariant(Metal.GOLD, 585, "1000.00");
        // Half of the seller's price is metal at the first quote.
        db.jdbc().update("""
                UPDATE product_variants SET weight_grams = round(500 / (0.585 *
                    (SELECT price_per_gram FROM metal_price_snapshots LIMIT 1)), 3) WHERE id = ?
                """, variant);
        campaign(variant, "60");
        clock.setBaku("2026-11-11", "00:05");
        job.run();
        BigDecimal before = db.price(variant);
        assertThat(before).isEqualByComparingTo(floor(variant, "60"));

        db.quote(Metal.GOLD, "2026-11-11", "7200.0000", QuoteSource.CBAR);
        metalJob.repriceLocked(Trigger.INTERNAL).orElseThrow();
        assertThat(db.price(variant)).isGreaterThan(before).isEqualByComparingTo(floor(variant, "60"));
        assertThat(basePrice(variant)).isEqualByComparingTo("1000.00");
        assertThat(reasons(variant)).containsExactly("CAMPAIGN", "CAMPAIGN");
    }
}
