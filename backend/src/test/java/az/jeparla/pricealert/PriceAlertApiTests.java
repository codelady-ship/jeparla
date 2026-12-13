package az.jeparla.pricealert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Category;
import az.jeparla.product.Fineness;
import az.jeparla.product.Metal;
import az.jeparla.store.Store;
import az.jeparla.support.AuthIntegrationTest;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;

/** Price targets and the email choice (#359): own alerts only, validation, replace, limit. */
@AuthIntegrationTest
class PriceAlertApiTests extends MerchantApiTestBase {

    private static final String ALERTS = "/api/v1/price-alerts";

    private long listedProduct(String price) {
        return tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            return data.publicProduct(store, data.category(), data.fineness(Metal.GOLD), price).getId();
        });
    }

    private static String target(String amount) {
        return "{\"amount\": \"%s\", \"currency\": \"AZN\"}".formatted(amount);
    }

    @Test
    void guestsHaveNoAlerts() throws Exception {
        mvc.perform(get(ALERTS)).andExpect(status().isUnauthorized());
        mvc.perform(json(put(ALERTS + "/1"), target("10"))).andExpect(status().isUnauthorized());
        mvc.perform(get(ALERTS + "/settings")).andExpect(status().isUnauthorized());
    }

    @Test
    void aTargetIsSetReplacedAndPrivate() throws Exception {
        long buyer = newBuyer();
        long other = newBuyer();
        long product = listedProduct("150.00");

        mvc.perform(json(put(ALERTS + "/" + product), target("120")).with(buyer(buyer)))
                .andExpect(status().isNoContent());
        mvc.perform(get(ALERTS).with(buyer(buyer)))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].product.id").value(product))
                .andExpect(jsonPath("$[0].target.amount").value("120.00"))
                .andExpect(jsonPath("$[0].target.currency").value("AZN"))
                .andExpect(jsonPath("$[0].createdAt").isNotEmpty())
                .andExpect(jsonPath("$[0].notifiedAt").value(Matchers.nullValue()));
        mvc.perform(get(ALERTS).with(buyer(other))).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(delete(ALERTS + "/" + product).with(buyer(other))).andExpect(status().isNoContent());

        // Setting it again replaces the target and waits again.
        jdbc.update("UPDATE price_alerts SET notified_at = now() WHERE user_id = ?", buyer);
        mvc.perform(json(put(ALERTS + "/" + product), target("110.50")).with(buyer(buyer)))
                .andExpect(status().isNoContent());
        mvc.perform(get(ALERTS).with(buyer(buyer)))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].target.amount").value("110.50"))
                .andExpect(jsonPath("$[0].notifiedAt").value(Matchers.nullValue()));

        mvc.perform(delete(ALERTS + "/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
        mvc.perform(delete(ALERTS + "/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
        mvc.perform(get(ALERTS).with(buyer(buyer))).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void theTargetIsValidated() throws Exception {
        long buyer = newBuyer();
        long product = listedProduct("150.00");
        mvc.perform(json(put(ALERTS + "/" + product), target("0")).with(buyer(buyer)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("priceAlerts.amount"));
        mvc.perform(json(put(ALERTS + "/" + product), target("-5")).with(buyer(buyer)))
                .andExpect(status().isBadRequest());
        mvc.perform(json(put(ALERTS + "/" + product), target("1,5")).with(buyer(buyer)))
                .andExpect(status().isBadRequest());
        mvc.perform(json(put(ALERTS + "/" + product), "{\"amount\": \"10\", \"currency\": \"USD\"}")
                .with(buyer(buyer))).andExpect(status().isBadRequest());
        mvc.perform(json(put(ALERTS + "/999999999"), target("10")).with(buyer(buyer)))
                .andExpect(status().isNotFound());
        // Any positive amount is fine, also one above today's price.
        mvc.perform(json(put(ALERTS + "/" + product), target("200")).with(buyer(buyer)))
                .andExpect(status().isNoContent());
    }

    @Test
    void anAccountKeepsAtMostOneHundredTargets() throws Exception {
        long buyer = newBuyer();
        List<Long> products = tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            Category category = data.category();
            Fineness fineness = data.fineness(Metal.GOLD);
            List<Long> ids = new ArrayList<>();
            for (int i = 0; i <= PriceAlertService.MAX_ALERTS; i++) {
                ids.add(data.publicProduct(store, category, fineness, "10.00").getId());
            }
            return ids;
        });
        for (long id : products.subList(0, PriceAlertService.MAX_ALERTS)) {
            jdbc.update("INSERT INTO price_alerts (user_id, product_id, target_amount, target_currency) "
                    + "VALUES (?, ?, ?, 'AZN')", buyer, id, new BigDecimal("5.00"));
        }
        mvc.perform(json(put(ALERTS + "/" + products.getLast()), target("5")).with(buyer(buyer)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("priceAlerts.limit"));
        // Replacing an existing target is still fine.
        mvc.perform(json(put(ALERTS + "/" + products.getFirst()), target("4")).with(buyer(buyer)))
                .andExpect(status().isNoContent());
    }

    @Test
    void emailIsOnByDefaultAndCanBeTurnedOff() throws Exception {
        long buyer = newBuyer();
        long other = newBuyer();
        mvc.perform(get(ALERTS + "/settings").with(buyer(buyer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailEnabled").value(true));
        mvc.perform(json(put(ALERTS + "/settings"), "{\"emailEnabled\": false}").with(buyer(buyer)))
                .andExpect(status().isNoContent());
        mvc.perform(get(ALERTS + "/settings").with(buyer(buyer))).andExpect(jsonPath("$.emailEnabled").value(false));
        mvc.perform(get(ALERTS + "/settings").with(buyer(other))).andExpect(jsonPath("$.emailEnabled").value(true));
        mvc.perform(json(put(ALERTS + "/settings"), "{}").with(buyer(buyer))).andExpect(status().isBadRequest());
        mvc.perform(json(put(ALERTS + "/settings"), "{\"emailEnabled\": true}").with(buyer(buyer)))
                .andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT email_enabled FROM price_alert_settings WHERE user_id = ?",
                Boolean.class, buyer)).isTrue();
    }
}
