package az.jeparla.pricealert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.Store;
import az.jeparla.support.AuthIntegrationTest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The price-drop job on PostgreSQL (#359): a restart sends nothing twice (watermark), one drop notice a day per buyer
 * and product, a reached target once, no email when the buyer turned it off or the address is not confirmed.
 */
@AuthIntegrationTest
class PriceDropJobTests extends MerchantApiTestBase {

    @Autowired
    private PriceDropJob job;

    private long listedProduct(String price) {
        return tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            return data.publicProduct(store, data.category(), data.fineness(Metal.GOLD), price).getId();
        });
    }

    /** The seller lowers the price: the variant and its history row, written {@code ago} before now. */
    private long lowerPrice(long product, String from, String to, Instant at) {
        long variant = jdbc.queryForObject("SELECT id FROM product_variants WHERE product_id = ?", Long.class,
                product);
        jdbc.update("UPDATE product_variants SET price = ?::numeric WHERE id = ?", to, variant);
        return jdbc.queryForObject("""
                INSERT INTO price_history (variant_id, price, previous_price, currency, reason, created_at)
                VALUES (?, ?::numeric, ?::numeric, 'AZN', 'MERCHANT', ?) RETURNING id
                """, Long.class, variant, to, from, java.sql.Timestamp.from(at));
    }

    /** Starts the job right before {@code historyId}, so rows of other tests do not count here. */
    private void watermarkBefore(long historyId) {
        jdbc.update("UPDATE job_watermarks SET last_id = ? WHERE name = 'price-drops'", historyId - 1);
    }

    private long notifications(long user, String kind) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ? AND kind = ?", Long.class,
                user, kind);
    }

    private long emails(long user) {
        return jdbc.queryForObject("SELECT count(*) FROM email_outbox WHERE user_id = ?", Long.class, user);
    }

    @Test
    void aDropIsToldOnceADayAndARestartSendsNothingTwice() throws Exception {
        // Noon in Baku: the hours below stay on the day they are meant for, whenever the test runs.
        Instant now = LocalDate.now(PriceDropJob.ZONE).atTime(12, 0).atZone(PriceDropJob.ZONE).toInstant();
        long saver = newBuyer();
        long carter = newBuyer();
        long unconfirmed = newBuyer();
        jdbc.update("UPDATE users SET email_verified = (id <> ?) WHERE id IN (?, ?, ?)", unconfirmed, saver, carter,
                unconfirmed);
        long product = listedProduct("100.00");
        mvc.perform(put("/api/v1/favorites/" + product).with(buyer(saver))).andExpect(status().isNoContent());
        mvc.perform(put("/api/v1/cart/" + product).with(buyer(unconfirmed))).andExpect(status().isNoContent());
        mvc.perform(put("/api/v1/cart/" + product).with(buyer(carter))).andExpect(status().isNoContent());
        mvc.perform(json(put("/api/v1/price-alerts/settings"), "{\"emailEnabled\": false}").with(buyer(carter)))
                .andExpect(status().isNoContent());

        long first = lowerPrice(product, "100.00", "90.00", now.minus(Duration.ofHours(1)));
        watermarkBefore(first);
        job.run(now);

        assertThat(notifications(saver, "PRICE_DROPPED")).isOne();
        assertThat(notifications(carter, "PRICE_DROPPED")).isOne();
        assertThat(jdbc.queryForObject("SELECT body FROM notifications WHERE user_id = ? AND kind = 'PRICE_DROPPED'",
                String.class, saver)).contains("100 ₼").contains("90 ₼");
        assertThat(jdbc.queryForObject("SELECT link FROM notifications WHERE user_id = ? AND kind = 'PRICE_DROPPED'",
                String.class, saver)).startsWith("/products/");
        assertThat(emails(saver)).isOne();
        // Email turned off: in-app only.
        assertThat(emails(carter)).isZero();
        // Address not confirmed: in-app only, a stranger's inbox never gets these.
        assertThat(notifications(unconfirmed, "PRICE_DROPPED")).isOne();
        assertThat(emails(unconfirmed)).isZero();
        assertThat(jdbc.queryForObject("SELECT last_id FROM job_watermarks WHERE name = 'price-drops'", Long.class))
                .isGreaterThanOrEqualTo(first);

        // A restart reads after the watermark: nothing twice.
        job.run(now);
        assertThat(notifications(saver, "PRICE_DROPPED")).isOne();

        // Another drop the same day: no second notice.
        lowerPrice(product, "90.00", "85.00", now.plus(Duration.ofHours(1)));
        job.run(now.plus(Duration.ofHours(2)));
        assertThat(notifications(saver, "PRICE_DROPPED")).isOne();

        // A day later a new drop is told, from the price the buyer was told about last.
        lowerPrice(product, "85.00", "80.00", now.plus(Duration.ofHours(25)));
        job.run(now.plus(Duration.ofHours(26)));
        assertThat(notifications(saver, "PRICE_DROPPED")).isEqualTo(2);
        assertThat(jdbc.queryForObject("""
                SELECT body FROM notifications WHERE user_id = ? AND kind = 'PRICE_DROPPED' ORDER BY id DESC LIMIT 1
                """, String.class, saver)).contains("90 ₼").contains("80 ₼");
    }

    @Test
    void aSecondDropOnTheSameDayIsToldTheNextDayIfItHolds() throws Exception {
        Instant now = LocalDate.now(PriceDropJob.ZONE).atTime(12, 0).atZone(PriceDropJob.ZONE).toInstant();
        long saver = newBuyer();
        long holds = listedProduct("100.00");
        long rises = listedProduct("100.00");
        for (long product : new long[] {holds, rises}) {
            mvc.perform(put("/api/v1/favorites/" + product).with(buyer(saver))).andExpect(status().isNoContent());
        }
        watermarkBefore(lowerPrice(holds, "100.00", "90.00", now.minus(Duration.ofHours(1))));
        lowerPrice(rises, "100.00", "90.00", now.minus(Duration.ofHours(1)));
        job.run(now);
        assertThat(notifications(saver, "PRICE_DROPPED")).isEqualTo(2);

        lowerPrice(holds, "90.00", "85.00", now.plus(Duration.ofHours(1)));
        lowerPrice(rises, "90.00", "85.00", now.plus(Duration.ofHours(1)));
        job.run(now.plus(Duration.ofHours(2)));
        assertThat(notifications(saver, "PRICE_DROPPED")).as("one notice a day about a product").isEqualTo(2);

        // In the night one of them goes back to the price that was told.
        jdbc.update("UPDATE product_variants SET price = 90 WHERE product_id = ?", rises);
        job.run(now.plus(Duration.ofHours(24)));
        job.run(now.plus(Duration.ofHours(25)));

        assertThat(notifications(saver, "PRICE_DROPPED")).isEqualTo(3);
        assertThat(jdbc.queryForObject("SELECT body FROM notifications WHERE user_id = ? AND kind = 'PRICE_DROPPED'"
                + " ORDER BY id DESC LIMIT 1", String.class, saver)).contains("90 ₼").contains("85 ₼");
    }

    @Test
    void aDropOnTheDayOfAStockNoticeIsToldTheNextDayIfItHolds() throws Exception {
        Instant now = LocalDate.now(PriceDropJob.ZONE).atTime(12, 0).atZone(PriceDropJob.ZONE).toInstant();
        long saver = newBuyer();
        long holds = listedProduct("100.00");
        long rises = listedProduct("100.00");
        for (long product : new long[] {holds, rises}) {
            mvc.perform(put("/api/v1/favorites/" + product).with(buyer(saver))).andExpect(status().isNoContent());
            jdbc.update("INSERT INTO stock_notices (user_id, product_id, status, notified_at)"
                    + " VALUES (?, ?, 'IN_STOCK', ?)", saver, product,
                    java.sql.Timestamp.from(now.minus(Duration.ofHours(2))));
        }
        watermarkBefore(lowerPrice(holds, "100.00", "90.00", now.minus(Duration.ofHours(1))));
        lowerPrice(rises, "100.00", "90.00", now.minus(Duration.ofHours(1)));

        job.run(now);
        job.run(now.plus(Duration.ofHours(1)));
        assertThat(notifications(saver, "PRICE_DROPPED")).as("one notice a day about a product").isZero();

        // In the night one of them goes up again.
        jdbc.update("UPDATE product_variants SET price = 100 WHERE product_id = ?", rises);
        job.run(now.plus(Duration.ofHours(24)));
        job.run(now.plus(Duration.ofHours(25)));

        assertThat(jdbc.queryForList("SELECT body FROM notifications WHERE user_id = ? AND kind = 'PRICE_DROPPED'",
                String.class, saver)).singleElement().asString().contains("100 ₼").contains("90 ₼");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM price_drop_waiting WHERE user_id = ?", Long.class,
                saver)).isZero();
    }

    @Test
    void aCampaignDayThatStartsAtNightIsToldInTheMorning() throws Exception {
        long saver = newBuyer();
        long product = listedProduct("100.00");
        mvc.perform(put("/api/v1/favorites/" + product).with(buyer(saver))).andExpect(status().isNoContent());
        Instant midnight = LocalDate.now(PriceDropJob.ZONE).atStartOfDay(PriceDropJob.ZONE).toInstant();
        watermarkBefore(lowerPrice(product, "100.00", "90.00", midnight.plus(Duration.ofMinutes(5))));

        job.runUnlessQuiet(midnight.plus(Duration.ofMinutes(25)));
        assertThat(notifications(saver, "PRICE_DROPPED")).isZero();
        job.runUnlessQuiet(midnight.plus(Duration.ofMinutes(9 * 60 + 25)));
        assertThat(notifications(saver, "PRICE_DROPPED")).isOne();
    }

    @Test
    void aReachedTargetIsToldOnceAndAgainOnlyAfterItIsSetAgain() throws Exception {
        Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        long buyer = newBuyer();
        long product = listedProduct("150.00");
        mvc.perform(json(put("/api/v1/price-alerts/" + product), "{\"amount\": \"120\", \"currency\": \"AZN\"}")
                .with(buyer(buyer))).andExpect(status().isNoContent());

        job.run(now);
        assertThat(notifications(buyer, "PRICE_TARGET_REACHED")).isZero();

        long drop = lowerPrice(product, "150.00", "119.99", now.minus(Duration.ofHours(1)));
        watermarkBefore(drop);
        job.run(now);
        assertThat(notifications(buyer, "PRICE_TARGET_REACHED")).isOne();
        assertThat(jdbc.queryForObject("SELECT notified_at IS NOT NULL FROM price_alerts WHERE user_id = ?",
                Boolean.class, buyer)).isTrue();
        job.run(now.plus(Duration.ofHours(1)));
        assertThat(notifications(buyer, "PRICE_TARGET_REACHED")).isOne();

        // Set again (here above today's price): waits again and is told on the next run.
        mvc.perform(json(put("/api/v1/price-alerts/" + product), "{\"amount\": \"130\", \"currency\": \"AZN\"}")
                .with(buyer(buyer))).andExpect(status().isNoContent());
        job.run(now.plus(Duration.ofHours(2)));
        assertThat(notifications(buyer, "PRICE_TARGET_REACHED")).isEqualTo(2);
    }

    @Test
    void aPriceToldAsAReachedTargetIsNotToldAgainButAFurtherFallIs() throws Exception {
        Instant now = LocalDate.now(PriceDropJob.ZONE).atTime(12, 0).atZone(PriceDropJob.ZONE).toInstant();
        long buyer = newBuyer();
        long same = listedProduct("100.00");
        long falls = listedProduct("100.00");
        for (long product : new long[] {same, falls}) {
            mvc.perform(put("/api/v1/favorites/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
            mvc.perform(json(put("/api/v1/price-alerts/" + product), "{\"amount\": \"85\", \"currency\": \"AZN\"}")
                    .with(buyer(buyer))).andExpect(status().isNoContent());
        }
        watermarkBefore(lowerPrice(same, "100.00", "90.00", now.minus(Duration.ofHours(1))));
        lowerPrice(falls, "100.00", "85.00", now.minus(Duration.ofHours(1)));
        job.run(now);
        assertThat(notifications(buyer, "PRICE_DROPPED")).isOne();
        assertThat(notifications(buyer, "PRICE_TARGET_REACHED")).isOne();

        lowerPrice(same, "90.00", "85.00", now.plus(Duration.ofHours(1)));
        lowerPrice(falls, "85.00", "80.00", now.plus(Duration.ofHours(1)));
        job.run(now.plus(Duration.ofHours(2)));
        assertThat(notifications(buyer, "PRICE_TARGET_REACHED")).isEqualTo(2);
        assertThat(notifications(buyer, "PRICE_DROPPED")).isOne();

        job.run(now.plus(Duration.ofHours(24)));
        assertThat(notifications(buyer, "PRICE_DROPPED")).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT body FROM notifications WHERE user_id = ? AND kind = 'PRICE_DROPPED'"
                + " ORDER BY id DESC LIMIT 1", String.class, buyer)).contains("85 ₼").contains("80 ₼");
    }
}
