package az.jeparla.pricealert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.notification.UnsubscribeTokens;
import az.jeparla.product.Category;
import az.jeparla.product.Fineness;
import az.jeparla.product.Metal;
import az.jeparla.product.ProductFirstPublished;
import az.jeparla.push.PushService;
import az.jeparla.push.PushStore;
import az.jeparla.store.Store;
import az.jeparla.support.AuthIntegrationTest;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.MediaType;

/**
 * Buyer notices (#365) over HTTP and the database: one-click unsubscribe without signing in, the store news switch,
 * store news once a day per store, and push subscriptions (own only, removed on request).
 */
@AuthIntegrationTest
class BuyerNoticesApiTests extends MerchantApiTestBase {

    private static final String UA_PUBLIC =
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private static final String AUTH = "BTBZMqHH6r4Tts7J_aSIgg";

    @Autowired
    private UnsubscribeTokens tokens;

    @Autowired
    private ApplicationEventPublisher events;

    @Autowired
    private PushStore pushStore;

    private Boolean emailEnabled(long userId) {
        List<Boolean> found = jdbc.queryForList(
                "SELECT email_enabled FROM price_alert_settings WHERE user_id = ?", Boolean.class, userId);
        return found.isEmpty() ? null : found.getFirst();
    }

    @Test
    void theEmailLinkTurnsEmailsOffWithoutSigningIn() throws Exception {
        long buyer = newBuyer();
        long other = newBuyer();
        String token = tokens.token(buyer);

        // As a mail app does it (RFC 8058): a form POST with List-Unsubscribe=One-Click.
        mvc.perform(post("/api/v1/email/unsubscribe").param("token", token)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED).content("List-Unsubscribe=One-Click"))
                .andExpect(status().isNoContent());
        assertThat(emailEnabled(buyer)).isFalse();
        assertThat(emailEnabled(other)).isNull();
        mvc.perform(get("/api/v1/price-alerts/settings").with(buyer(buyer)))
                .andExpect(jsonPath("$.emailEnabled").value(false))
                .andExpect(jsonPath("$.storeNewsEnabled").value(true));

        // Again: still fine (idempotent).
        mvc.perform(post("/api/v1/email/unsubscribe?token=" + token)).andExpect(status().isNoContent());
    }

    @Test
    void aWrongTokenChangesNothing() throws Exception {
        long buyer = newBuyer();
        String token = tokens.token(buyer);
        String forged = (buyer + 1) + token.substring(token.indexOf('.'));
        mvc.perform(post("/api/v1/email/unsubscribe").param("token", forged))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("unsubscribe.token"));
        mvc.perform(post("/api/v1/email/unsubscribe").param("token", "nonsense")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/email/unsubscribe")).andExpect(status().isBadRequest());
        assertThat(emailEnabled(buyer)).isNull();
        assertThat(emailEnabled(buyer + 1)).isNull();
    }

    @Test
    void storeNewsCanBeTurnedOffWithoutTouchingEmails() throws Exception {
        long buyer = newBuyer();
        mvc.perform(json(put("/api/v1/price-alerts/settings"), "{\"emailEnabled\": true, \"storeNewsEnabled\": false}")
                .with(buyer(buyer))).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/price-alerts/settings").with(buyer(buyer)))
                .andExpect(jsonPath("$.emailEnabled").value(true))
                .andExpect(jsonPath("$.storeNewsEnabled").value(false));
        // Without the field the store news choice stays.
        mvc.perform(json(put("/api/v1/price-alerts/settings"), "{\"emailEnabled\": false}").with(buyer(buyer)))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/price-alerts/settings").with(buyer(buyer)))
                .andExpect(jsonPath("$.emailEnabled").value(false))
                .andExpect(jsonPath("$.storeNewsEnabled").value(false));
    }

    @Test
    void fansOfAStoreHearAboutANewProductOnceADay() throws Exception {
        long fan = newBuyer();
        long quiet = newBuyer();
        long stranger = newBuyer();
        long[] ids = tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            Category category = data.category();
            Fineness fineness = data.fineness(Metal.GOLD);
            return new long[] {store.getId(), data.publicProduct(store, category, fineness, "100.00").getId(),
                    data.publicProduct(store, category, fineness, "120.00").getId(),
                    data.publicProduct(store, category, fineness, "130.00").getId()};
        });
        long storeId = ids[0];
        mvc.perform(put("/api/v1/favorites/" + ids[1]).with(buyer(fan))).andExpect(status().isNoContent());
        mvc.perform(put("/api/v1/favorites/" + ids[1]).with(buyer(quiet))).andExpect(status().isNoContent());
        mvc.perform(json(put("/api/v1/price-alerts/settings"), "{\"emailEnabled\": true, \"storeNewsEnabled\": false}")
                .with(buyer(quiet))).andExpect(status().isNoContent());

        // As the admin's approval does: the event, then the commit.
        tx.executeWithoutResult(status -> events.publishEvent(new ProductFirstPublished(ids[2], storeId)));

        assertThat(notices(fan)).isOne();
        assertThat(jdbc.queryForObject(
                "SELECT link FROM notifications WHERE user_id = ? AND kind = 'STORE_NEW_PRODUCT'", String.class, fan))
                .startsWith("/stores/");
        assertThat(notices(quiet)).isZero();
        assertThat(notices(stranger)).isZero();

        // A second new product the same day: no second notice.
        tx.executeWithoutResult(status -> events.publishEvent(new ProductFirstPublished(ids[3], storeId)));
        assertThat(notices(fan)).isOne();
    }

    private int notices(long userId) {
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM notifications WHERE user_id = ? AND kind = 'STORE_NEW_PRODUCT'", Integer.class,
                userId);
        return count == null ? 0 : count;
    }

    private static String subscription(String endpoint) {
        return "{\"endpoint\": \"%s\", \"keys\": {\"p256dh\": \"%s\", \"auth\": \"%s\"}}"
                .formatted(endpoint, UA_PUBLIC, AUTH);
    }

    @Test
    void aBrowserSubscribesAndUnsubscribesAndOnlyItsOwnerCanRemoveIt() throws Exception {
        long buyer = newBuyer();
        long other = newBuyer();
        String endpoint = "https://fcm.googleapis.com/fcm/send/test-" + buyer;

        mvc.perform(get("/api/v1/push/key")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/push/key").with(buyer(buyer)))
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.publicKey").value(AuthIntegrationTest.PUSH_PUBLIC_KEY));
        mvc.perform(json(put("/api/v1/push/subscriptions"), subscription(endpoint)))
                .andExpect(status().isUnauthorized());
        mvc.perform(json(put("/api/v1/push/subscriptions"), subscription(endpoint)).with(buyer(buyer)))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/push/subscriptions").param("endpoint", endpoint).with(buyer(buyer)))
                .andExpect(jsonPath("$.subscribed").value(true));
        mvc.perform(get("/api/v1/push/subscriptions").param("endpoint", endpoint).with(buyer(other)))
                .andExpect(jsonPath("$.subscribed").value(false));

        // Someone else cannot remove it.
        mvc.perform(delete("/api/v1/push/subscriptions").param("endpoint", endpoint).with(buyer(other)))
                .andExpect(status().isNoContent());
        assertThat(pushStore.forUser(buyer)).hasSize(1);

        mvc.perform(delete("/api/v1/push/subscriptions").param("endpoint", endpoint).with(buyer(buyer)))
                .andExpect(status().isNoContent());
        // Unsubscribed: nothing left to send to.
        assertThat(pushStore.forUser(buyer)).isEmpty();
    }

    @Test
    void onlyKnownPushServicesValidKeysAndTenBrowsers() throws Exception {
        long buyer = newBuyer();
        mvc.perform(json(put("/api/v1/push/subscriptions"), subscription("https://127.0.0.1/push")).with(buyer(buyer)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("push.endpoint"));
        mvc.perform(json(put("/api/v1/push/subscriptions"),
                "{\"endpoint\": \"https://fcm.googleapis.com/fcm/send/x\", \"keys\": {\"p256dh\": \"AAAA\", "
                        + "\"auth\": \"" + AUTH + "\"}}").with(buyer(buyer)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("push.keys"));
        for (int i = 0; i < PushService.MAX_SUBSCRIPTIONS; i++) {
            mvc.perform(json(put("/api/v1/push/subscriptions"),
                    subscription("https://fcm.googleapis.com/fcm/send/limit-" + buyer + "-" + i)).with(buyer(buyer)))
                    .andExpect(status().isNoContent());
        }
        mvc.perform(json(put("/api/v1/push/subscriptions"),
                subscription("https://fcm.googleapis.com/fcm/send/limit-" + buyer + "-x")).with(buyer(buyer)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("push.limit"));
        // The same browser again is an update, not a new one.
        mvc.perform(json(put("/api/v1/push/subscriptions"),
                subscription("https://fcm.googleapis.com/fcm/send/limit-" + buyer + "-0")).with(buyer(buyer)))
                .andExpect(status().isNoContent());
        jdbc.update("DELETE FROM push_subscriptions WHERE user_id = ?", buyer);
    }
}
