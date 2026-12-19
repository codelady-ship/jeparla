package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import az.jeparla.support.TestVideos;
import com.jayway.jsonpath.JsonPath;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Two requests about one product or store at the same time (#388, #389, #392): the one that waits works on what the
 * first one left, and never waits long.
 */
@AuthIntegrationTest
class ProductRaceTests extends MerchantApiTestBase {

    private static final String PRODUCTS = "/api/v1/merchant/products";
    private static final String ADMIN_NOTE = "Foto məhsula uyğun deyil";

    private static JwtRequestPostProcessor admin(long userId) {
        return jwt().jwt(token -> token.subject(String.valueOf(userId)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    /** An approved gold product with a photo. */
    private long approvedProduct(Seller seller) throws Exception {
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "850.00"));
        attachPng(seller, product);
        jdbc.update("UPDATE products SET status = 'APPROVED', published_at = now() WHERE id = ?", product);
        return product;
    }

    private CompletableFuture<MockHttpServletResponse> send(MockHttpServletRequestBuilder request) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                return mvc.perform(request).andReturn().getResponse();
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
    }

    /** Waits until a database session waits for a lock. */
    private void awaitOneWaiting() {
        for (int i = 0; i < 200; i++) {
            // The session list is cached for a whole transaction; a pool connection may have opened since.
            jdbc.execute("SELECT pg_stat_clear_snapshot()");
            Long waiting = jdbc.queryForObject(
                    "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'", Long.class);
            if (waiting != null && waiting > 0) {
                return;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
        throw new AssertionError("no session waits for a lock");
    }

    /** Runs {@code sql}, sends {@code request}, which reads the old values and waits, and only then commits. */
    private MockHttpServletResponse sentDuring(MockHttpServletRequestBuilder request, String sql, Object... args)
            throws Exception {
        CompletableFuture<MockHttpServletResponse> response = tx.execute(status -> {
            jdbc.update(sql, args);
            CompletableFuture<MockHttpServletResponse> sent = send(request);
            awaitOneWaiting();
            return sent;
        });
        return response.get(30, TimeUnit.SECONDS);
    }

    private Map<String, Object> row(long product) {
        return jdbc.queryForMap("SELECT status, review_note, hidden_by_seller, audience, name_az, video_key,"
                + " deleted_at IS NOT NULL AS deleted FROM products WHERE id = ?", product);
    }

    private static String code(MockHttpServletResponse response) throws Exception {
        return JsonPath.read(response.getContentAsString(), "$.code");
    }

    /** The edit form of {@link #approvedProduct} with only the audience changed: no new review. */
    private String audienceForm(long product) {
        Map<String, Object> ids = jdbc.queryForMap("SELECT p.category_id, v.id, v.fineness_id FROM products p"
                + " JOIN product_variants v ON v.product_id = p.id WHERE p.id = ?", product);
        return goldProduct((Long) ids.get("category_id"), ((Number) ids.get("fineness_id")).longValue(), "850.00")
                .replace("\"materialKind\"", "\"audience\": \"WOMEN\", \"materialKind\"")
                .replace("{\"finenessId\"", "{\"id\": " + ids.get("id") + ", \"finenessId\"");
    }

    // ------------------------------------------------------------------ #389

    @Test
    void aNameSavedWhileTheVideoIsAttachedKeepsBoth() throws Exception {
        Seller seller = seller(SellerKind.FASHION, true);
        long category = category();
        long product = createProduct(seller, beadsProduct(category, "Muncuqlu bilərzik"));
        byte[] mp4 = TestVideos.mp4("mp42", "avc1", 9500, 1080, 1920, true);
        String path = PRODUCTS + "/" + product;
        String key = JsonPath.read(body(mvc.perform(json(post(path + "/video/uploads"),
                "{\"contentType\": \"video/mp4\", \"sizeBytes\": %d}".formatted(mp4.length)).with(seller.token()))
                .andExpect(status().isOk()).andReturn()), "$.key");
        storage.put(key, mp4, "video/mp4");
        AtomicReference<CompletableFuture<MockHttpServletResponse>> rename = new AtomicReference<>();
        storage.beforeNextPublish(() -> {
            rename.set(send(json(put(path), beadsProduct(category, "Yeni ad")).with(seller.token())));
            awaitOneWaiting();
        });

        mvc.perform(json(put(path + "/video"), "{\"key\": \"%s\"}".formatted(key)).with(seller.token()))
                .andExpect(status().isCreated());

        assertThat(rename.get().get(30, TimeUnit.SECONDS).getStatus()).isEqualTo(200);
        assertThat(row(product)).containsEntry("name_az", "Yeni ad").containsEntry("video_key", key);
    }

    @Test
    void anEditDoesNotBringBackAProductAnAdminTookDown() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = approvedProduct(seller);

        MockHttpServletResponse edit = sentDuring(
                json(put(PRODUCTS + "/" + product), audienceForm(product)).with(seller.token()),
                "UPDATE products SET status = 'INACTIVE', review_note = ? WHERE id = ?", ADMIN_NOTE, product);

        assertThat(edit.getStatus()).isEqualTo(200);
        assertThat(row(product)).containsEntry("audience", "WOMEN").containsEntry("status", "INACTIVE")
                .containsEntry("review_note", ADMIN_NOTE).containsEntry("hidden_by_seller", false);
    }

    @Test
    void anEditDoesNotBringBackADeletedProduct() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = approvedProduct(seller);

        MockHttpServletResponse edit = sentDuring(
                json(put(PRODUCTS + "/" + product), audienceForm(product)).with(seller.token()),
                "UPDATE products SET status = 'INACTIVE', deleted_at = now() WHERE id = ?", product);

        assertThat(edit.getStatus()).isEqualTo(404);
        assertThat(row(product)).containsEntry("deleted", true).containsEntry("status", "INACTIVE");
    }

    @Test
    void aProductHiddenWhileAnAdminTakesItDownCannotBeShownAgain() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = approvedProduct(seller);
        String path = PRODUCTS + "/" + product + "/status";

        MockHttpServletResponse hide = sentDuring(json(patch(path), "{\"status\": \"INACTIVE\"}").with(seller.token()),
                "UPDATE products SET status = 'INACTIVE', review_note = ? WHERE id = ?", ADMIN_NOTE, product);

        // It is already INACTIVE: nothing to do, and the seller did not become the one who hid it.
        assertThat(hide.getStatus()).isEqualTo(200);
        assertThat(row(product)).containsEntry("status", "INACTIVE").containsEntry("hidden_by_seller", false);
        mvc.perform(json(patch(path), "{\"status\": \"APPROVED\"}").with(seller.token()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.status_transition"));
    }

    @Test
    void anAdminDecisionSeesWhatTheSellerDidMeanwhile() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = approvedProduct(seller);

        MockHttpServletResponse decision = sentDuring(json(post("/api/v1/admin/products/" + product + "/decision"),
                "{\"decision\": \"DEACTIVATE\", \"reason\": \"%s\"}".formatted(ADMIN_NOTE)).with(admin(newBuyer())),
                "UPDATE products SET status = 'INACTIVE', hidden_by_seller = true, name_az = 'Yeni ad' WHERE id = ?",
                product);

        assertThat(decision.getStatus()).isEqualTo(409);
        assertThat(code(decision)).isEqualTo("admin.status_transition");
        assertThat(row(product)).containsEntry("hidden_by_seller", true).containsEntry("name_az", "Yeni ad");
    }

    // ------------------------------------------------------------------ #392

    @Test
    void anApprovalThatWaitedDoesNotUndoABlock() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String path = "/api/v1/admin/stores/" + seller.storeId() + "/status";
        long adminId = newBuyer();

        MockHttpServletResponse approval = sentDuring(json(post(path), "{\"status\": \"APPROVED\"}").with(admin(adminId)),
                "UPDATE stores SET status = 'BLOCKED', status_note = ? WHERE id = ?", ADMIN_NOTE, seller.storeId());

        assertThat(approval.getStatus()).isEqualTo(409);
        assertThat(code(approval)).isEqualTo("conflict");
        String store = "SELECT status, status_note FROM stores WHERE id = ?";
        assertThat(jdbc.queryForMap(store, seller.storeId())).containsEntry("status", "BLOCKED")
                .containsEntry("status_note", ADMIN_NOTE);

        // Decided again, knowing about the block: the reason goes with it.
        mvc.perform(json(post(path), "{\"status\": \"APPROVED\"}").with(admin(adminId))).andExpect(status().isOk());
        assertThat(jdbc.queryForMap(store, seller.storeId())).containsEntry("status", "APPROVED")
                .containsEntry("status_note", null);
    }

    // ------------------------------------------------------------------ #388

    @Test
    void aBusyStoreAnswersSoonInsteadOfHoldingAConnection() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = approvedProduct(seller);
        long second = approvedProduct(seller);

        tx.executeWithoutResult(status -> {
            jdbc.queryForList("SELECT id FROM stores WHERE id = ? FOR UPDATE", seller.storeId());
            try {
                MockHttpServletResponse edit = send(json(put(PRODUCTS + "/" + product), audienceForm(product))
                        .header("Accept-Language", "en").with(seller.token())).get(20, TimeUnit.SECONDS);
                assertThat(edit.getStatus()).isEqualTo(409);
                assertThat(code(edit)).isEqualTo("busy");
                assertThat(edit.getContentAsString()).contains("Try again in a few seconds");

                MockHttpServletResponse pause = send(post("/api/v1/merchant/campaigns/999999999/pause")
                        .with(seller.token())).get(20, TimeUnit.SECONDS);
                assertThat(pause.getStatus()).isEqualTo(409);
                assertThat(code(pause)).isEqualTo("busy");

                // Each product says so; the second one is not waited for again.
                MockHttpServletResponse bulk = send(json(post(PRODUCTS + "/bulk-status"),
                        "{\"ids\": [%d, %d], \"status\": \"INACTIVE\"}".formatted(product, second))
                        .with(seller.token())).get(20, TimeUnit.SECONDS);
                assertThat(bulk.getStatus()).isEqualTo(200);
                assertThat(JsonPath.<java.util.List<String>>read(bulk.getContentAsString(), "$[*].code"))
                        .containsExactly("busy", "busy");
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });

        assertThat(row(product)).containsEntry("status", "APPROVED").containsEntry("audience", "UNISEX");
        mvc.perform(json(put(PRODUCTS + "/" + product), audienceForm(product)).with(seller.token()))
                .andExpect(status().isOk());
    }

    @Test
    void bulkChangesOfOneAccountAreLimited() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        String pricing = "{\"ids\": [999999999], \"pricingMode\": \"FIXED\"}";
        String statuses = "{\"ids\": [999999999], \"status\": \"IN_REVIEW\"}";
        // Both share one counter.
        for (int i = 0; i < RateLimitPolicy.PRODUCT_BULK_ACCOUNT.defaultLimit(); i++) {
            mvc.perform((i % 2 == 0 ? json(post(PRODUCTS + "/bulk-pricing"), pricing)
                    : json(post(PRODUCTS + "/bulk-status"), statuses)).with(seller.token()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$[0].code").value("not_found"));
        }
        mvc.perform(json(post(PRODUCTS + "/bulk-pricing"), pricing).with(seller.token()))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("rate_limited"));
        mvc.perform(json(post(PRODUCTS + "/bulk-status"), statuses).with(seller.token()))
                .andExpect(status().isTooManyRequests());
        mvc.perform(json(post(PRODUCTS + "/bulk-pricing"), pricing).with(other.token())).andExpect(status().isOk());
    }

    @Test
    void productChangesOfOneAccountAreLimited() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        String missing = PRODUCTS + "/999999999";
        // Products and variants share one counter, and a refused request counts too.
        for (int i = 0; i < RateLimitPolicy.PRODUCT_CHANGE_ACCOUNT.defaultLimit(); i++) {
            mvc.perform(delete(i % 2 == 0 ? missing : missing + "/variants/1").with(seller.token()))
                    .andExpect(status().isNotFound());
        }
        mvc.perform(delete(missing).with(seller.token()))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("rate_limited"));
        mvc.perform(json(patch(missing + "/status"), "{\"status\": \"INACTIVE\"}").with(seller.token()))
                .andExpect(status().isTooManyRequests());
        mvc.perform(delete(missing).with(other.token())).andExpect(status().isNotFound());
    }
}
