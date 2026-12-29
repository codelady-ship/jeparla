package az.jeparla.pricealert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.store.Store;
import az.jeparla.support.AuthIntegrationTest;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;

/** Notices about holidays and the last day of a discount on PostgreSQL (#360): each once, only what is true. */
@AuthIntegrationTest
class CampaignNoticeJobTests extends MerchantApiTestBase {

    private static final String HOLIDAY = """
            {"name": {"az": "Test bayramı", "en": "Test day", "ru": "Тест"}, "day": "%s", "yearly": %s, "active": %s}
            """;

    @Autowired
    private CampaignNoticeJob job;

    private final LocalDate today = LocalDate.now(PriceDropJob.ZONE);
    private final Instant noon = today.atTime(12, 0).atZone(PriceDropJob.ZONE).toInstant();

    private static JwtRequestPostProcessor admin(long userId) {
        return jwt().jwt(token -> token.subject(String.valueOf(userId)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    private long listedProduct() {
        return tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            return data.publicProduct(store, data.category(), data.fineness(Metal.GOLD), "100.00").getId();
        });
    }

    /** A campaign of the product's store whose price of 90 the product has now. */
    private long campaign(long product, LocalDate startsOn, LocalDate endsOn) {
        long id = jdbc.queryForObject("""
                INSERT INTO campaigns (store_id, name, kind, discount_type, discount_value, floor_type, floor_value,
                                       starts_on, ends_on)
                SELECT store_id, 'Test', 'HOLIDAY', 'PERCENT', 10, 'FIXED', 1, ?, ? FROM products WHERE id = ?
                RETURNING id
                """, Long.class, startsOn, endsOn, product);
        jdbc.update("INSERT INTO campaign_products (campaign_id, product_id) VALUES (?, ?)", id, product);
        if (!startsOn.isAfter(today)) {
            jdbc.update("UPDATE product_variants SET base_price = 100, price = 90, campaign_id = ? WHERE product_id = ?",
                    id, product);
        }
        return id;
    }

    private long notices(long user, String kind) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ? AND kind = ?", Long.class,
                user, kind);
    }

    private long saver(long product) throws Exception {
        long buyer = newBuyer();
        mvc.perform(put("/api/v1/favorites/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
        return buyer;
    }

    @Test
    void aBuyerHearsOnceThatADiscountEndsToday() throws Exception {
        long product = listedProduct();
        long buyer = saver(product);
        campaign(product, today.minusDays(3), today);

        job.run(noon);
        job.run(noon);

        assertThat(notices(buyer, "PRICE_DISCOUNT_ENDS")).isOne();
        assertThat(jdbc.queryForObject("SELECT body FROM notifications WHERE user_id = ? AND kind = 'PRICE_DISCOUNT_ENDS'",
                String.class, buyer)).contains("90 ₼").doesNotContain("daha 0");
    }

    @Test
    void aDiscountThatGoesOnOrLastedOneDayIsNotCalledEnding() throws Exception {
        long goesOn = listedProduct();
        campaign(goesOn, today.minusDays(3), today);
        campaign(goesOn, today.plusDays(1), today.plusDays(5));
        long oneDay = listedProduct();
        campaign(oneDay, today, today);
        long later = listedProduct();
        campaign(later, today.minusDays(3), today.plusDays(1));
        long stopped = listedProduct();
        jdbc.update("UPDATE campaigns SET paused_at = now() WHERE id = ?", campaign(stopped, today.minusDays(3), today));
        long[] buyers = {saver(goesOn), saver(oneDay), saver(later), saver(stopped)};

        job.run(noon);

        for (long buyer : buyers) {
            assertThat(notices(buyer, "PRICE_DISCOUNT_ENDS")).isZero();
        }
    }

    @Test
    void storesHearOfAHolidayAWeekBeforeAndSeeItInTheirForm() throws Exception {
        long adminId = newBuyer();
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller waiting = seller(SellerKind.PRECIOUS, false);
        LocalDate day = today.plusDays(7);
        long holiday = id(mvc.perform(json(post("/api/v1/admin/holidays"), HOLIDAY.formatted(day, false, true))
                .with(admin(adminId))).andExpect(status().isCreated()).andReturn());
        long hidden = id(mvc.perform(json(post("/api/v1/admin/holidays"), HOLIDAY.formatted(day, false, false))
                .with(admin(adminId))).andExpect(status().isCreated()).andReturn());

        job.run(noon);
        job.run(noon);

        String about = "SELECT count(*) FROM notifications WHERE user_id = (SELECT owner_id FROM stores WHERE id = ?)"
                + " AND kind = 'HOLIDAY_COMING' AND link = ?";
        assertThat(jdbc.queryForObject(about, Long.class, seller.storeId(), "/merchant/pricing?holiday=" + holiday))
                .isOne();
        assertThat(jdbc.queryForObject(about, Long.class, seller.storeId(), "/merchant/pricing?holiday=" + hidden))
                .isZero();
        assertThat(jdbc.queryForObject(about, Long.class, waiting.storeId(), "/merchant/pricing?holiday=" + holiday))
                .as("a store that is not open yet").isZero();
        mvc.perform(get("/api/v1/merchant/campaigns/holidays").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + holiday + ")].date").value(day.toString()))
                .andExpect(jsonPath("$[?(@.id == " + hidden + ")]").isEmpty());
        // Out of the way of the other tests of this context.
        mvc.perform(json(put("/api/v1/admin/holidays/" + holiday), HOLIDAY.formatted(day, false, false))
                .with(admin(adminId))).andExpect(status().isOk()).andExpect(jsonPath("$.active").value(false));
    }

    @Test
    void onlyAnAdminChangesTheList() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        String body = HOLIDAY.formatted(today, true, true);
        mvc.perform(get("/api/v1/admin/holidays").with(seller.token())).andExpect(status().isForbidden());
        mvc.perform(json(post("/api/v1/admin/holidays"), body).with(seller.token())).andExpect(status().isForbidden());
        mvc.perform(json(put("/api/v1/admin/holidays/1"), body).with(seller.token())).andExpect(status().isForbidden());
        mvc.perform(json(post("/api/v1/admin/holidays"), HOLIDAY.formatted("1990-01-01", true, true))
                        .with(admin(newBuyer()))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("admin.holiday_day"));
    }
}
