package az.jeparla.campaign;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** The merchant campaign API (#360): prices change at once, the seller's price is kept, only the own store. */
@AuthIntegrationTest
class CampaignApiTests extends MerchantApiTestBase {

    private static final String CAMPAIGNS = "/api/v1/merchant/campaigns";
    private static final String PRODUCTS = "/api/v1/merchant/products";

    private static LocalDate today() {
        return LocalDate.now(ZoneId.of("Asia/Baku"));
    }

    private static String campaign(long productId, String floorType, String floor, LocalDate from, LocalDate to) {
        return """
                {"name": "Həftə sonu", "kind": "SPECIAL", "discountType": "PERCENT", "discountValue": "10",
                 "floorType": "%s", "floorValue": "%s", "startsOn": "%s", "endsOn": "%s", "productIds": [%d]}
                """.formatted(floorType, floor, from, to, productId);
    }

    private static String tenPercent(long productId) {
        return campaign(productId, "FIXED", "700", today(), today().plusDays(5));
    }

    private BigDecimal price(long productId) {
        return jdbc.queryForObject("SELECT price FROM product_variants WHERE product_id = ?", BigDecimal.class,
                productId);
    }

    @Test
    void createPauseResumeAndEditKeepTheSellersPrice() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long fineness = fineness(Metal.GOLD);
        long product = createProduct(seller, goldProduct(category(), fineness, "850.00"));
        long variant = jdbc.queryForObject("SELECT id FROM product_variants WHERE product_id = ?", Long.class, product);

        mvc.perform(json(post(CAMPAIGNS + "/preview"), tenPercent(product)).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.variants[0].price.amount").value("850.00"))
                .andExpect(jsonPath("$.variants[0].days.length()").value(6))
                .andExpect(jsonPath("$.variants[0].days[0].price.amount").value("765.00"));
        assertThat(price(product)).as("a preview saves nothing").isEqualByComparingTo("850.00");

        long id = id(mvc.perform(json(post(CAMPAIGNS), tenPercent(product)).with(seller.token()))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("RUNNING")).andReturn());
        assertThat(price(product)).isEqualByComparingTo("765.00");
        mvc.perform(get(PRODUCTS + "/" + product).with(seller.token()))
                .andExpect(jsonPath("$.variants[0].price.amount").value("850.00"))
                .andExpect(jsonPath("$.variants[0].campaignPrice.amount").value("765.00"));

        // Saving the edit form: the discount is taken from the seller's new price, never from the discounted one.
        mvc.perform(json(put(PRODUCTS + "/" + product + "/variants/" + variant), """
                        {"finenessId": %d, "weightGrams": "3.25", "size": "17", "pricingMode": "FIXED",
                         "price": "900.00", "stockStatus": "IN_STOCK"}
                        """.formatted(fineness)).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.price.amount").value("900.00"))
                .andExpect(jsonPath("$.campaignPrice.amount").value("810.00"));

        mvc.perform(post(CAMPAIGNS + "/" + id + "/pause").with(seller.token()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PAUSED"));
        assertThat(price(product)).isEqualByComparingTo("900.00");
        mvc.perform(post(CAMPAIGNS + "/" + id + "/resume").with(seller.token()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RUNNING"));
        assertThat(price(product)).isEqualByComparingTo("810.00");

        assertThat(jdbc.queryForList("SELECT reason || ' ' || price FROM price_history WHERE variant_id = ? ORDER BY id",
                String.class, variant)).containsExactly("MERCHANT 850.00", "CAMPAIGN 765.00", "MERCHANT 810.00",
                        "CAMPAIGN 900.00", "CAMPAIGN 810.00");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action LIKE 'CAMPAIGN_%' AND target_id = ?",
                Long.class, String.valueOf(seller.storeId()))).isEqualTo(3);
    }

    /** Waits until {@code expected} sessions wait for a lock. */
    private void awaitWaiting(long expected) throws InterruptedException {
        for (int i = 0; i < 200; i++) {
            Long waiting = jdbc.queryForObject(
                    "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'", Long.class);
            if (waiting != null && waiting >= expected) {
                return;
            }
            Thread.sleep(50);
        }
        throw new AssertionError("no " + expected + " sessions wait for a lock");
    }

    private CompletableFuture<Integer> sendForStatus(MockHttpServletRequestBuilder request) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                return mvc.perform(request).andReturn().getResponse().getStatus();
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
    }

    @Test
    void aPriceThatChangesWhileTheCampaignIsCreatedIsNotLost() throws Exception {
        ensureQuote(Metal.GOLD);
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "1000.00"));

        CompletableFuture<Integer> created = tx.execute(status -> {
            jdbc.update("UPDATE product_variants SET price = 1200 WHERE product_id = ?", product);
            CompletableFuture<Integer> request = sendForStatus(json(post(CAMPAIGNS),
                    campaign(product, "METAL_PERCENT", "1", today(), today().plusDays(5))).with(seller.token()));
            try {
                awaitWaiting(1);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
            return request;
        });

        assertThat(created.get(30, TimeUnit.SECONDS)).isEqualTo(201);
        assertThat(jdbc.queryForObject("SELECT base_price FROM product_variants WHERE product_id = ?",
                BigDecimal.class, product)).isEqualByComparingTo("1200.00");
        assertThat(price(product)).isEqualByComparingTo("1080.00");
    }

    @Test
    void anEditDuringAPauseDoesNotBringTheCampaignBack() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long fineness = fineness(Metal.GOLD);
        long product = createProduct(seller, goldProduct(category(), fineness, "850.00"));
        long variant = jdbc.queryForObject("SELECT id FROM product_variants WHERE product_id = ?", Long.class, product);
        long id = id(mvc.perform(json(post(CAMPAIGNS), tenPercent(product)).with(seller.token()))
                .andExpect(status().isCreated()).andReturn());

        record Both(CompletableFuture<Integer> pause, CompletableFuture<Integer> edit) {
        }
        Both both = tx.execute(status -> {
            jdbc.queryForList("SELECT id FROM product_variants WHERE id = ? FOR UPDATE", variant);
            try {
                CompletableFuture<Integer> pause = sendForStatus(post(CAMPAIGNS + "/" + id + "/pause").with(seller.token()));
                awaitWaiting(1);
                CompletableFuture<Integer> edit = sendForStatus(json(put(PRODUCTS + "/" + product + "/variants/" + variant), """
                        {"finenessId": %d, "weightGrams": "3.25", "size": "17", "pricingMode": "FIXED",
                         "price": "900.00", "stockStatus": "IN_STOCK"}
                        """.formatted(fineness)).with(seller.token()));
                awaitWaiting(2);
                return new Both(pause, edit);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        });

        assertThat(both.pause().get(30, TimeUnit.SECONDS)).isEqualTo(200);
        assertThat(both.edit().get(30, TimeUnit.SECONDS)).isEqualTo(200);
        assertThat(price(product)).isEqualByComparingTo("900.00");
        assertThat(jdbc.queryForObject("SELECT campaign_id FROM product_variants WHERE id = ?", Long.class, variant))
                .isNull();
    }

    @Test
    void aProductIsInOneCampaignADay() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "850.00"));
        long first = id(mvc.perform(json(post(CAMPAIGNS), tenPercent(product)).with(seller.token()))
                .andExpect(status().isCreated()).andReturn());
        mvc.perform(json(post(CAMPAIGNS), tenPercent(product)).with(seller.token()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("merchant.campaign_overlap"));
        mvc.perform(json(post(CAMPAIGNS), campaign(product, "FIXED", "700", today().plusDays(6), today().plusDays(8)))
                .with(seller.token())).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("SCHEDULED"));

        mvc.perform(post(CAMPAIGNS + "/" + first + "/pause").with(seller.token())).andExpect(status().isOk());
        mvc.perform(json(post(CAMPAIGNS), tenPercent(product)).with(seller.token())).andExpect(status().isCreated());
        mvc.perform(post(CAMPAIGNS + "/" + first + "/resume").with(seller.token()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("merchant.campaign_overlap"));
    }

    @Test
    void wrongTermsAreRefused() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "850.00"));
        refused(seller, campaign(product, "FIXED", "700", today().minusDays(1), today()), "merchant.campaign_dates");
        refused(seller, campaign(product, "FIXED", "700", today(), today().plusDays(90)), "merchant.campaign_dates");
        refused(seller, campaign(product, "FIXED", "0", today(), today()), "merchant.campaign_floor");
        refused(seller, tenPercent(product).replace("\"10\"", "\"95\""), "merchant.campaign_discount");

        Seller beads = seller(SellerKind.FASHION, true);
        long bracelet = createProduct(beads, beadsProduct(category(), "Muncuq qolbaq"));
        refused(beads, campaign(bracelet, "METAL_PERCENT", "20", today(), today()), "merchant.campaign_floor_metal");
    }

    private void refused(Seller seller, String body, String code) throws Exception {
        mvc.perform(json(post(CAMPAIGNS), body).with(seller.token()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(code));
    }

    @Test
    void onlyTheOwnerReachesACampaignAndItsProducts() throws Exception {
        Seller owner = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        long product = createProduct(owner, goldProduct(category(), fineness(Metal.GOLD), "850.00"));
        long id = id(mvc.perform(json(post(CAMPAIGNS), tenPercent(product)).with(owner.token()))
                .andExpect(status().isCreated()).andReturn());

        mvc.perform(get(CAMPAIGNS + "/" + id).with(other.token())).andExpect(status().isForbidden());
        mvc.perform(post(CAMPAIGNS + "/" + id + "/pause").with(other.token())).andExpect(status().isForbidden());
        mvc.perform(json(post(CAMPAIGNS), tenPercent(product)).with(other.token())).andExpect(status().isForbidden());
        mvc.perform(json(post(CAMPAIGNS + "/preview"), tenPercent(product)).with(other.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get(CAMPAIGNS).with(other.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get(CAMPAIGNS + "/999999999").with(owner.token())).andExpect(status().isNotFound());
        mvc.perform(get(CAMPAIGNS).with(buyer(newBuyer()))).andExpect(status().isForbidden());
        mvc.perform(get(CAMPAIGNS)).andExpect(status().isUnauthorized());

        jdbc.update("UPDATE stores SET status = 'BLOCKED' WHERE id = ?", owner.storeId());
        mvc.perform(post(CAMPAIGNS + "/" + id + "/pause").with(owner.token()))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("merchant.store_blocked"));
        assertThat(price(product)).isEqualByComparingTo("765.00");
    }

    @Test
    void previewsAndChangesOfOneAccountAreLimited() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        // Create, pause and resume share one counter, and a refused request counts too.
        String[] changes = {CAMPAIGNS + "/999999999/pause", CAMPAIGNS + "/999999999/resume"};
        for (int i = 0; i < RateLimitPolicy.CAMPAIGN_CHANGE_ACCOUNT.defaultLimit(); i++) {
            mvc.perform(post(changes[i % 2]).with(seller.token())).andExpect(status().isNotFound());
        }
        for (String change : changes) {
            mvc.perform(post(change).with(seller.token())).andExpect(status().isTooManyRequests())
                    .andExpect(jsonPath("$.code").value("rate_limited"));
        }
        mvc.perform(json(post(CAMPAIGNS), tenPercent(999999999)).with(seller.token()))
                .andExpect(status().isTooManyRequests());

        // Previews have their own counter.
        for (int i = 0; i < RateLimitPolicy.CAMPAIGN_PREVIEW_ACCOUNT.defaultLimit(); i++) {
            mvc.perform(json(post(CAMPAIGNS + "/preview"), tenPercent(999999999)).with(seller.token()))
                    .andExpect(status().isNotFound());
        }
        mvc.perform(json(post(CAMPAIGNS + "/preview"), tenPercent(999999999)).with(seller.token()))
                .andExpect(status().isTooManyRequests());

        // Another seller is not affected.
        mvc.perform(post(changes[0]).with(other.token())).andExpect(status().isNotFound());
    }
}
