package az.jeparla.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** What waits for an admin decision reaches every admin once per store and kind (#633). */
@AuthIntegrationTest
class AdminNoticesApiTests extends MerchantApiTestBase {

    private static final String MINE = "/api/v1/notifications";

    private long admin;
    private long other;

    @BeforeEach
    void twoActiveAdmins() {
        admin = tx.execute(status -> data.admin().getId());
        other = tx.execute(status -> data.admin().getId());
    }

    /** Other tests of this database count the active admins. */
    @AfterEach
    void noAdminLeft() {
        jdbc.update("DELETE FROM user_roles WHERE user_id IN (?, ?)", admin, other);
    }

    private List<Map<String, Object>> notices(long userId, String kind, Seller seller) throws Exception {
        String page = body(mvc.perform(get(MINE).param("size", "50").with(AdminTestTokens.admin(userId)))
                .andExpect(status().isOk()).andReturn());
        return JsonPath.read(page, "$.content[?(@.kind == '" + kind + "' && @.storeId == " + seller.storeId() + ")]");
    }

    private void submit(Seller seller, long productId) throws Exception {
        mvc.perform(json(patch("/api/v1/merchant/products/" + productId + "/status"), "{\"status\": \"IN_REVIEW\"}")
                .with(seller.token())).andExpect(status().isOk());
    }

    private long productWithPhoto(Seller seller) throws Exception {
        long productId = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "700.00"));
        attachPng(seller, productId);
        return productId;
    }

    @Test
    void aNewStoreIsToldToEveryAdminUntilItIsDecided() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        for (long id : List.of(admin, other)) {
            List<Map<String, Object>> told = notices(id, "ADMIN_STORE_APPLIED", seller);
            assertThat(told).hasSize(1);
            assertThat(told.getFirst()).containsEntry("handled", false).containsEntry("count", 1)
                    .containsEntry("link", "/admin/stores?status=PENDING");
        }
        jdbc.update("UPDATE stores SET status = 'APPROVED', approved_at = now() WHERE id = ?", seller.storeId());
        assertThat(notices(admin, "ADMIN_STORE_APPLIED", seller).getFirst()).containsEntry("handled", true);
        // The seller hears nothing of it.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ?", Long.class,
                seller.userId())).isZero();
    }

    @Test
    void productsOfOneStoreAreOneRowAndEachAdminReadsForThemselves() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long first = productWithPhoto(seller);
        submit(seller, first);
        submit(seller, productWithPhoto(seller));
        List<Map<String, Object>> told = notices(admin, "ADMIN_PRODUCTS_SENT", seller);
        assertThat(told).hasSize(1);
        assertThat(told.getFirst()).containsEntry("count", 2).containsEntry("handled", false);

        mvc.perform(post(MINE + "/" + told.getFirst().get("id") + "/read").with(AdminTestTokens.admin(other)))
                .andExpect(status().isNotFound());
        mvc.perform(post(MINE + "/" + told.getFirst().get("id") + "/read").with(AdminTestTokens.admin(admin)))
                .andExpect(status().isOk());
        assertThat(notices(admin, "ADMIN_PRODUCTS_SENT", seller).getFirst().get("readAt")).isNotNull();
        assertThat(notices(other, "ADMIN_PRODUCTS_SENT", seller).getFirst().get("readAt")).isNull();

        // After it was read, the next product is news again.
        submit(seller, productWithPhoto(seller));
        assertThat(notices(admin, "ADMIN_PRODUCTS_SENT", seller)).hasSize(2);
        assertThat(notices(other, "ADMIN_PRODUCTS_SENT", seller).getFirst()).containsEntry("count", 3);

        jdbc.update("UPDATE products SET status = 'RETURNED', review_note = 'Şəkil' WHERE id = ?", first);
        submit(seller, first);
        assertThat(notices(admin, "ADMIN_PRODUCTS_RESENT", seller)).hasSize(1);

        jdbc.update("UPDATE products SET status = 'APPROVED', published_at = now() WHERE store_id = ?", seller.storeId());
        assertThat(notices(admin, "ADMIN_PRODUCTS_SENT", seller))
                .allSatisfy(notice -> assertThat(notice).containsEntry("handled", true));
    }

    @Test
    void aStoreThatWritesInTheChatForTheFirstTimeIsToldOnce() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        for (String text : List.of("salam", "qızıl üzük")) {
            mvc.perform(json(post("/api/v1/merchant/chat/sync"), """
                    {"storeId": %d, "device": "%s", "baseVersion": 0, "state": null, "stop": null, "messages": [
                     {"id": "%s", "at": "2026-12-07T06:00:00Z", "from": "SELLER", "content": {"text": "%s"}}]}
                    """.formatted(seller.storeId(), UUID.randomUUID(), UUID.randomUUID(), text))
                    .with(seller.token())).andExpect(status().isOk());
        }
        List<Map<String, Object>> told = notices(admin, "ADMIN_CHAT_WRITTEN", seller);
        assertThat(told).hasSize(1);
        // Reading a chat is no decision: there is nothing to handle.
        assertThat(told.getFirst()).containsEntry("count", 1).containsEntry("handled", null)
                .containsEntry("link", "/admin/chats/" + seller.storeId());
    }

    @Test
    void aSellerSeesNoNoticeOfTheAdmins() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        mvc.perform(get(MINE).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(get(MINE)).andExpect(status().isUnauthorized());
    }
}
