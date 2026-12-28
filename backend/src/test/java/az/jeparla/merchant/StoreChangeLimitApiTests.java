package az.jeparla.merchant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** One seller account cannot keep the store lock and the connection pool busy with store changes (#413). */
@AuthIntegrationTest
class StoreChangeLimitApiTests extends MerchantApiTestBase {

    private static final String POSTS = "/api/v1/merchant/store/posts";
    private static final String MISSING_POST = POSTS + "/999999999";

    @Test
    void storeChangesOfOneAccountShareOneLimit() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        // A refused request counts too.
        for (int i = 0; i < RateLimitPolicy.STORE_CHANGE_ACCOUNT.defaultLimit(); i++) {
            mvc.perform(delete(MISSING_POST).with(seller.token())).andExpect(status().isNotFound());
        }

        List<MockHttpServletRequestBuilder> changes = List.of(
                delete(MISSING_POST),
                json(post(POSTS), "{\"keys\": [\"stores/1/posts/x.png\"]}"),
                json(put(MISSING_POST + "/media/order"), "{\"mediaIds\": [1]}"),
                json(post("/api/v1/merchant/documents"), "{\"key\": \"x\", \"declarationAccepted\": true}"),
                json(put("/api/v1/merchant/promo"), "{\"percent\": 10, \"enabled\": true}"),
                json(put("/api/v1/merchant/ai/store-models"), "{\"modelIds\": []}"),
                json(put("/api/v1/merchant/store"), """
                        {"name": "Test Zərgər", "whatsapp": "050 123 45 67", "city": "Bakı",
                         "address": "Nizami küçəsi 10", "openingHours": "Mo-Sa 10:00-19:00", "sellerKind": "PRECIOUS"}
                        """),
                post("/api/v1/merchant/store/code-acceptance"));
        for (MockHttpServletRequestBuilder change : changes) {
            mvc.perform(change.with(seller.token()))
                    .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("rate_limited"));
        }
        mvc.perform(delete(MISSING_POST).with(other.token())).andExpect(status().isNotFound());
    }
}
