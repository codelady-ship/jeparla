package az.jeparla.pricealert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.Store;
import az.jeparla.support.AuthIntegrationTest;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Stock notices and the honest "old price" on PostgreSQL (#360, V80): the trigger, the queue and the SQL. */
@AuthIntegrationTest
class StockNoticeJobTests extends MerchantApiTestBase {

    @Autowired
    private StockNoticeJob job;

    @Autowired
    private PriceDropStore prices;

    private long listedProduct() {
        return tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            return data.publicProduct(store, data.category(), data.fineness(Metal.GOLD), "100.00").getId();
        });
    }

    /** The seller changes the stock; the trigger queues it, here moved to {@code at}. */
    private void stock(long product, String value, Instant at) {
        jdbc.update("UPDATE product_variants SET stock_status = ? WHERE product_id = ?", value, product);
        jdbc.update("UPDATE stock_changes SET created_at = ? WHERE product_id = ?", Timestamp.from(at), product);
    }

    private long notifications(long user, String kind) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ? AND kind = ?", Long.class,
                user, kind);
    }

    private long queued(long product) {
        return jdbc.queryForObject("SELECT count(*) FROM stock_changes WHERE product_id = ?", Long.class, product);
    }

    @Test
    void outAndBackAreToldOnceADayToCartAndFavourites() throws Exception {
        Instant noon = LocalDate.now(PriceDropJob.ZONE).plusDays(1).atTime(12, 0).atZone(PriceDropJob.ZONE).toInstant();
        long saver = newBuyer();
        long carter = newBuyer();
        long product = listedProduct();
        mvc.perform(put("/api/v1/favorites/" + product).with(buyer(saver))).andExpect(status().isNoContent());
        mvc.perform(put("/api/v1/cart/" + product).with(buyer(carter))).andExpect(status().isNoContent());
        jdbc.update("DELETE FROM stock_changes WHERE product_id = ?", product);

        // A save of the form that leaves the stock as it was queues nothing.
        jdbc.update("UPDATE product_variants SET stock_status = stock_status, price = 99 WHERE product_id = ?", product);
        assertThat(queued(product)).isZero();

        stock(product, "OUT_OF_STOCK", noon.minus(Duration.ofMinutes(1)));
        job.run(noon);
        assertThat(notifications(saver, "PRODUCT_OUT_OF_STOCK")).as("not settled yet").isZero();
        job.run(noon.plus(Duration.ofMinutes(10)));
        assertThat(notifications(saver, "PRODUCT_OUT_OF_STOCK")).isOne();
        assertThat(notifications(carter, "PRODUCT_OUT_OF_STOCK")).isOne();
        assertThat(queued(product)).isZero();
        job.run(noon.plus(Duration.ofHours(1)));
        assertThat(notifications(saver, "PRODUCT_OUT_OF_STOCK")).isOne();

        stock(product, "IN_STOCK", noon.plus(Duration.ofHours(2)));
        job.run(noon.plus(Duration.ofHours(3)));
        assertThat(notifications(saver, "PRODUCT_BACK_IN_STOCK")).as("one notice a day").isZero();
        job.runUnlessQuiet(noon.plus(Duration.ofHours(13)));
        assertThat(notifications(saver, "PRODUCT_BACK_IN_STOCK")).as("quiet at night").isZero();
        job.runUnlessQuiet(noon.plus(Duration.ofHours(22)));
        assertThat(notifications(saver, "PRODUCT_BACK_IN_STOCK")).isOne();
        job.runUnlessQuiet(noon.plus(Duration.ofHours(23)));
        assertThat(notifications(saver, "PRODUCT_BACK_IN_STOCK")).isOne();
    }

    @Test
    void removingTheOnlyVariantInStockIsQueued() {
        long product = listedProduct();
        jdbc.update("DELETE FROM stock_changes WHERE product_id = ?", product);
        jdbc.update("UPDATE product_variants SET deleted_at = now() WHERE product_id = ?", product);
        assertThat(jdbc.queryForMap("SELECT previous_status, status FROM stock_changes WHERE product_id = ?", product))
                .containsEntry("previous_status", "IN_STOCK").containsEntry("status", null);
    }

    @Test
    void theOldPriceIsTheLowestRealPriceOfThirtyDays() {
        Instant now = Instant.now();
        long product = listedProduct();
        long variant = jdbc.queryForObject("SELECT id FROM product_variants WHERE product_id = ?", Long.class, product);
        long store = jdbc.queryForObject("SELECT store_id FROM products WHERE id = ?", Long.class, product);
        Instant since = now.minus(Duration.ofDays(30));
        change(variant, "80.00", "70.00", now.minus(Duration.ofDays(40)));
        change(variant, "70.00", "120.00", now.minus(Duration.ofDays(35)));
        change(variant, "120.00", "110.00", now.minus(Duration.ofDays(10)));
        change(variant, "110.00", "130.00", now.minus(Duration.ofDays(5)));
        change(variant, "130.00", "100.00", now.minus(Duration.ofHours(1)));
        assertThat(prices.lowestBeforeDiscount(variant, since)).as("no campaign, no discount").isEmpty();

        Long campaign = jdbc.queryForObject("""
                INSERT INTO campaigns (store_id, name, kind, discount_type, discount_value, floor_type, floor_value,
                                       starts_on, ends_on)
                VALUES (?, 'Test', 'SPECIAL', 'PERCENT', 10, 'FIXED', 1, current_date, current_date) RETURNING id
                """, Long.class, store);
        jdbc.update("UPDATE product_variants SET base_price = 130, price = 100, campaign_id = ? WHERE id = ?", campaign,
                variant);

        // 70 is older than 30 days, 130 was higher: 110.
        assertThat(prices.lowestBeforeDiscount(variant, since).orElseThrow())
                .isEqualByComparingTo(new BigDecimal("110.00"));
    }

    private void change(long variant, String from, String to, Instant at) {
        jdbc.update("""
                INSERT INTO price_history (variant_id, price, previous_price, currency, reason, created_at)
                VALUES (?, ?::numeric, ?::numeric, 'AZN', 'MERCHANT', ?)
                """, variant, to, from, Timestamp.from(at));
    }
}
