package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The percentage over the metal price for many products, and the campaign limits of #383, on PostgreSQL. */
@AuthIntegrationTest
class PricingApiTests extends MerchantApiTestBase {

    private static final String PRICING = "/api/v1/merchant/pricing";
    private static final String CAMPAIGNS = "/api/v1/merchant/campaigns";

    private BigDecimal gramPrice() {
        return jdbc.queryForObject("""
                SELECT price_per_gram FROM metal_price_snapshots WHERE metal = 'GOLD' AND status = 'APPLIED'
                ORDER BY quote_date DESC, id DESC LIMIT 1
                """, BigDecimal.class);
    }

    private Map<String, Object> variant(long product) {
        return jdbc.queryForMap("""
                SELECT price, pricing_mode, markup_percent, min_price, max_price FROM product_variants
                WHERE product_id = ?
                """, product);
    }

    @Test
    void theExampleUsesTodaysMetalPrice() throws Exception {
        ensureQuote(Metal.GOLD);
        Seller seller = seller(SellerKind.PRECIOUS, true);
        BigDecimal metal = new BigDecimal("3").multiply(new BigDecimal("0.585")).multiply(gramPrice());

        mvc.perform(get(PRICING + "/example").param("markupPercent", "20").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.metalValue.amount")
                        .value(metal.setScale(2, RoundingMode.HALF_UP).toPlainString()))
                .andExpect(jsonPath("$.price.amount").value(
                        metal.multiply(new BigDecimal("1.2")).setScale(2, RoundingMode.HALF_UP).toPlainString()));
        mvc.perform(get(PRICING + "/example").param("markupPercent", "-1").with(seller.token()))
                .andExpect(status().isBadRequest());
        mvc.perform(get(PRICING + "/example").with(buyer(newBuyer()))).andExpect(status().isForbidden());
    }

    @Test
    void theRuleIsSetPerProductAndOnlyOnOwnMetalProducts() throws Exception {
        ensureQuote(Metal.GOLD);
        Seller seller = seller(SellerKind.MIXED, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        long gold = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "850.00"));
        long beads = createProduct(seller, beadsProduct(category(), "Muncuq"));
        long foreign = createProduct(other, goldProduct(category(), fineness(Metal.GOLD), "900.00"));
        int purity = jdbc.queryForObject("SELECT f.value FROM product_variants v JOIN finenesses f ON f.id = v.fineness_id"
                + " WHERE v.product_id = ?", Integer.class, gold);
        BigDecimal expected = new BigDecimal("3.25").multiply(BigDecimal.valueOf(purity)).movePointLeft(3)
                .multiply(gramPrice()).multiply(new BigDecimal("1.25")).setScale(2, RoundingMode.HALF_UP);

        // A fixed price stays fixed unless the seller asks.
        String keep = "{\"ids\": [%d], \"markupPercent\": \"25\"}".formatted(gold);
        mvc.perform(json(post(PRICING + "/apply"), keep).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].ok").value(false))
                .andExpect(jsonPath("$[0].code").value("merchant.pricing_not_linked"));
        assertThat(variant(gold)).containsEntry("pricing_mode", "FIXED");

        String link = """
                {"ids": [%d, %d, %d], "markupPercent": "25", "minBelowPercent": "10", "maxAbovePercent": "30",
                 "linkFixed": true}
                """.formatted(gold, beads, foreign);
        mvc.perform(json(post(PRICING + "/preview"), link).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].variants[0].current.amount").value("850.00"))
                .andExpect(jsonPath("$.products[0].variants[0].price.amount").value(expected.toPlainString()))
                .andExpect(jsonPath("$.products[1].code").value("merchant.pricing_fashion"))
                .andExpect(jsonPath("$.products[2].code").value("auth.forbidden"));
        assertThat(variant(gold)).as("a preview saves nothing").containsEntry("pricing_mode", "FIXED");

        mvc.perform(json(post(PRICING + "/apply"), link).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].ok").value(true)).andExpect(jsonPath("$[1].ok").value(false))
                .andExpect(jsonPath("$[2].code").value("auth.forbidden"));
        Map<String, Object> after = variant(gold);
        assertThat(after).containsEntry("pricing_mode", "METAL_LINKED");
        assertThat((BigDecimal) after.get("price")).isEqualByComparingTo(expected);
        assertThat((BigDecimal) after.get("min_price")).isEqualByComparingTo(
                expected.multiply(new BigDecimal("0.9")).setScale(2, RoundingMode.HALF_UP));
        assertThat((BigDecimal) after.get("max_price")).isEqualByComparingTo(
                expected.multiply(new BigDecimal("1.3")).setScale(2, RoundingMode.HALF_UP));
        assertThat(variant(foreign)).containsEntry("pricing_mode", "FIXED");
    }

    @Test
    void aStoppedCampaignTakesNoPlaceAndNeedsOneToGoOn() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "850.00"));
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Baku"));
        // 49 planned ones, each on its own future day.
        jdbc.update("""
                INSERT INTO campaigns (store_id, name, kind, discount_type, discount_value, floor_type, floor_value,
                                       starts_on, ends_on)
                SELECT ?, 'P' || n, 'SPECIAL', 'PERCENT', 5, 'FIXED', 1, ?::date + n, ?::date + n
                FROM generate_series(100, 148) n
                """, seller.storeId(), today.toString(), today.toString());
        String body = """
                {"name": "Gündəlik", "kind": "DAILY_DECREASE", "discountType": "PERCENT", "discountValue": "1",
                 "floorType": "FIXED", "floorValue": "700", "startsOn": "%s", "endsOn": "%s", "productIds": [%d]}
                """;
        String now = body.formatted(today, today.plusDays(9), product);
        long first = id(mvc.perform(json(post(CAMPAIGNS), now).with(seller.token()))
                .andExpect(status().isCreated()).andReturn());
        String later = body.formatted(today.plusDays(20), today.plusDays(25), product);
        mvc.perform(json(post(CAMPAIGNS), later).with(seller.token())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.campaign_limit"));

        mvc.perform(post(CAMPAIGNS + "/" + first + "/pause").with(seller.token())).andExpect(status().isOk());
        mvc.perform(json(post(CAMPAIGNS), later).with(seller.token())).andExpect(status().isCreated());
        mvc.perform(post(CAMPAIGNS + "/" + first + "/resume").with(seller.token())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.campaign_limit"));

        String list = body(mvc.perform(get(CAMPAIGNS).with(seller.token())).andExpect(status().isOk()).andReturn());
        List<String> statuses = JsonPath.read(list, "$[*].status");
        assertThat(statuses).hasSize(51).last().as("the stopped one is last").isEqualTo("PAUSED");
    }

    @Test
    void theProductListShowsTheSellersPriceDuringACampaign() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "850.00"));
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Baku"));
        mvc.perform(json(post(CAMPAIGNS), """
                {"name": "Həftə", "kind": "SPECIAL", "discountType": "PERCENT", "discountValue": "10",
                 "floorType": "FIXED", "floorValue": "700", "startsOn": "%s", "endsOn": "%s", "productIds": [%d]}
                """.formatted(today, today.plusDays(5), product)).with(seller.token())).andExpect(status().isCreated());

        mvc.perform(get("/api/v1/merchant/products").with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].priceFrom").value("850.00"));
    }
}
