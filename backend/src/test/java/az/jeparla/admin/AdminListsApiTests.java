package az.jeparla.admin;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import java.util.List;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;

/**
 * What the admin lists carry for the panel (#40, frontend PR #175): the seller identity-check queue, real product
 * counts of stores, and price, fineness and first photo of products in review, null when unknown.
 */
@AuthIntegrationTest
class AdminListsApiTests extends MerchantApiTestBase {

    private static final String STORES = "/api/v1/admin/stores";
    private static final String PRODUCTS = "/api/v1/admin/products";

    /** Puts a product first in the review queue (oldest submission). */
    private void inReview(long productId) {
        jdbc.update("UPDATE products SET status = 'IN_REVIEW', submitted_at = TIMESTAMPTZ '2001-01-01 00:00:00+00'"
                + " + make_interval(secs => ?) WHERE id = ?", productId % 1000, productId);
    }

    @Test
    void theSellerCheckQueueSpansEveryStoreStatus() throws Exception {
        long adminId = newBuyer();
        Seller approved = seller(SellerKind.PRECIOUS, true);
        Seller pending = seller(SellerKind.PRECIOUS, false);
        jdbc.update("UPDATE stores SET seller_status = 'PENDING' WHERE id IN (?, ?)", approved.storeId(),
                pending.storeId());

        String approvedPath = "$.content[?(@.id == " + approved.storeId() + ")]";
        String pendingPath = "$.content[?(@.id == " + pending.storeId() + ")]";
        mvc.perform(get(STORES).param("sellerStatus", "PENDING").param("size", "100")
                        .with(AdminTestTokens.admin(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath(approvedPath + ".sellerStatus").value("PENDING"))
                .andExpect(jsonPath(approvedPath + ".status").value("APPROVED"))
                .andExpect(jsonPath(pendingPath + ".status").value("PENDING"));
        mvc.perform(get(STORES).param("sellerStatus", "PENDING").param("status", "APPROVED").param("size", "100")
                        .with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath(approvedPath).isNotEmpty())
                .andExpect(jsonPath(pendingPath).isEmpty());
        // Without parameters: store applications, as before.
        mvc.perform(get(STORES).param("size", "100").with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath("$.content[*].status").value(Matchers.everyItem(Matchers.is("PENDING"))));
    }

    @Test
    void storesCarryARealProductCount() throws Exception {
        long adminId = newBuyer();
        Seller seller = seller(SellerKind.PRECIOUS, false);
        mvc.perform(get(STORES + "/" + seller.storeId()).with(AdminTestTokens.admin(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productCount").value(0))
                .andExpect(jsonPath("$.whatsapp").value(Matchers.startsWith("+994")));
        ensureQuote(Metal.GOLD);
        long category = category();
        long fineness = fineness(Metal.GOLD);
        createProduct(seller, goldProduct(category, fineness, "100.00"));
        long removed = createProduct(seller, goldProduct(category, fineness, "120.00"));
        jdbc.update("UPDATE products SET status = 'INACTIVE', deleted_at = now() WHERE id = ?", removed);
        mvc.perform(get(STORES + "/" + seller.storeId()).with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath("$.productCount").value(1));
        mvc.perform(get(STORES).param("size", "100").with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath("$.content[?(@.id == " + seller.storeId() + ")].productCount").value(1));
    }

    @Test
    void productsInReviewShowPriceFinenessAndPhotoOrNull() throws Exception {
        long adminId = newBuyer();
        Seller seller = seller(SellerKind.MIXED, true);
        ensureQuote(Metal.GOLD);
        long fineness = fineness(Metal.GOLD);
        long gold = createProduct(seller, goldProduct(category(), fineness, "450.00"));
        long beads = createProduct(seller, beadsProduct(category(), "Muncuqlu bilərzik"));
        inReview(gold);
        inReview(beads);
        String goldPath = "$.content[?(@.id == " + gold + ")]";
        String beadsPath = "$.content[?(@.id == " + beads + ")]";
        String label = jdbc.queryForObject("SELECT label FROM finenesses WHERE id = ?", String.class, fineness);
        int value = jdbc.queryForObject("SELECT value FROM finenesses WHERE id = ?", Integer.class, fineness);

        mvc.perform(get(PRODUCTS).param("size", "100").with(AdminTestTokens.admin(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath(goldPath + ".priceFrom.amount").value("450.00"))
                .andExpect(jsonPath(goldPath + ".priceFrom.currency").value("AZN"))
                .andExpect(jsonPath(goldPath + ".fineness").value(value))
                .andExpect(jsonPath(goldPath + ".finenessLabel").value(label))
                .andExpect(jsonPath(goldPath + ".weightGrams").value("3.250"))
                .andExpect(jsonPath(goldPath + ".metal").value("GOLD"))
                .andExpect(jsonPath(goldPath + ".names.az").value("Qızıl üzük"))
                .andExpect(jsonPath(goldPath + ".variantCount").value(1))
                // No photo yet: null, not an empty string or a placeholder.
                .andExpect(jsonPath(goldPath + ".imageUrl").value(Matchers.contains(Matchers.nullValue())))
                .andExpect(jsonPath(beadsPath + ".priceFrom.amount").value("25.00"))
                .andExpect(jsonPath(beadsPath + ".fineness").value(Matchers.contains(Matchers.nullValue())))
                .andExpect(jsonPath(beadsPath + ".metal").value(Matchers.contains(Matchers.nullValue())))
                .andExpect(jsonPath(beadsPath + ".material").value("BEADS"));

        // The seller adds a photo to the draft and sends it to review again.
        jdbc.update("UPDATE products SET status = 'DRAFT', submitted_at = NULL WHERE id = ?", gold);
        attachPng(seller, gold);
        inReview(gold);
        mvc.perform(get(PRODUCTS).param("size", "100").with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath(goldPath + ".imageUrl").value(Matchers.contains(Matchers.endsWith(".png"))))
                .andExpect(jsonPath(goldPath + ".imageAiGenerated").value(false))
                .andExpect(jsonPath(goldPath + ".hasAiImage").value(false));
        // An approved AI photo comes after the original: the moderator still sees that the product has one (#318).
        jdbc.update("UPDATE product_images SET ai_generated = TRUE WHERE product_id = ?", gold);
        mvc.perform(get(PRODUCTS).param("size", "100").with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath(goldPath + ".hasAiImage").value(true));
    }

    /** #524: a live product is found by its status and name, taken down with a reason, and leaves the site. */
    @Test
    void anAdminFindsALiveProductAndTakesItDown() throws Exception {
        long adminId = newBuyer();
        Seller seller = seller(SellerKind.PRECIOUS, true);
        ensureQuote(Metal.GOLD);
        long live = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "310.00"));
        long removed = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "320.00"));
        String word = "Şəfəq" + live;
        jdbc.update("UPDATE products SET status = 'APPROVED', submitted_at = now(), published_at = now(), name_az = ?"
                + " WHERE id = ?", word + " üzük", live);
        jdbc.update("UPDATE products SET status = 'INACTIVE', deleted_at = now(), name_az = ? WHERE id = ?",
                word + " silinmiş", removed);
        String slug = jdbc.queryForObject("SELECT slug FROM products WHERE id = ?", String.class, live);
        mvc.perform(get("/api/v1/products/" + slug)).andExpect(status().isOk());

        // Folded words of the product and of the store, in any order.
        for (String q : List.of("uzuk SEFEQ" + live, "zerger " + word)) {
            mvc.perform(get(PRODUCTS).param("status", "APPROVED").param("q", q).with(AdminTestTokens.admin(adminId)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(1))
                    .andExpect(jsonPath("$.content[0].id").value(live));
        }
        // Without a status it is still the review queue.
        mvc.perform(get(PRODUCTS).param("q", word).with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath("$.totalElements").value(0));

        String decision = PRODUCTS + "/" + live + "/decision";
        mvc.perform(json(post(decision), "{\"decision\": \"DEACTIVATE\", \"reason\": \"qısa\"}")
                .with(AdminTestTokens.admin(adminId))).andExpect(status().isBadRequest());
        String body = "{\"decision\": \"DEACTIVATE\", \"reason\": \"Şikayət əsaslı çıxdı.\"}";
        mvc.perform(json(post(decision), body).with(AdminTestTokens.admin(seller.userId())))
                .andExpect(status().isForbidden());
        mvc.perform(json(post(decision), body).with(AdminTestTokens.admin(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("INACTIVE"));
        mvc.perform(get("/api/v1/products/" + slug)).andExpect(status().isNotFound());

        // Several statuses at once ("all"); the product its seller deleted is in none of them.
        mvc.perform(get(PRODUCTS).param("status", "IN_REVIEW,APPROVED,RETURNED,INACTIVE").param("q", word)
                        .with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].status").value("INACTIVE"))
                .andExpect(jsonPath("$.content[0].reviewNote").value("Şikayət əsaslı çıxdı."));
    }

    /** #525: a seller rejected by mistake or before a correction is found again and verified. */
    @Test
    void aRejectedSellerIsFoundAndVerifiedLater() throws Exception {
        long adminId = newBuyer();
        Seller seller = seller(SellerKind.PRECIOUS, true);
        jdbc.update("UPDATE stores SET seller_status = 'PENDING' WHERE id = ?", seller.storeId());
        ensureQuote(Metal.GOLD);
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "330.00"));
        attachPng(seller, product);
        String check = STORES + "/" + seller.storeId() + "/seller-check";
        mvc.perform(json(post(check), "{\"decision\": \"REJECTED\", \"reason\": \"VÖEN uyğun gəlmir.\"}")
                .with(AdminTestTokens.admin(adminId))).andExpect(status().isOk());
        String submit = "/api/v1/merchant/products/" + product + "/status";
        mvc.perform(json(patch(submit), "{\"status\": \"IN_REVIEW\"}").with(seller.token()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.seller_not_verified"));

        mvc.perform(get(STORES).param("sellerStatus", "REJECTED").param("size", "100")
                        .with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath("$.content[?(@.id == " + seller.storeId() + ")].sellerStatus").value("REJECTED"));
        mvc.perform(json(post(check), "{\"decision\": \"VERIFIED\"}").with(AdminTestTokens.admin(seller.userId())))
                .andExpect(status().isForbidden());
        mvc.perform(json(post(check), "{\"decision\": \"VERIFIED\"}").with(AdminTestTokens.admin(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sellerStatus").value("VERIFIED"));
        mvc.perform(json(patch(submit), "{\"status\": \"IN_REVIEW\"}").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_REVIEW"));
    }

    /** #532: rows older than the first page are reached by page, kind of target and words. */
    @Test
    void theAuditLogIsPagedFilteredAndSearched() throws Exception {
        long adminId = newBuyer();
        String mark = "Jurnal" + adminId;
        for (int i = 0; i < 105; i++) {
            jdbc.update("""
                    INSERT INTO audit_logs (actor_label, actor_role, action, target_type, target_id, target_name, reason)
                    VALUES ('system', 'SYSTEM', 'STORE_UPDATED', ?, ?, ?, 'Günəş səbəbi')
                    """, i == 0 ? "PRICE" : "STORE", String.valueOf(i), mark + " " + i);
        }
        String audit = "/api/v1/admin/audit";
        // One transaction time per row, the same order on every page: the oldest row is the last one.
        mvc.perform(get(audit).param("q", "gunes " + mark).param("size", "50").param("page", "2")
                        .with(AdminTestTokens.admin(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(105))
                .andExpect(jsonPath("$.content.length()").value(5))
                .andExpect(jsonPath("$.content[4].targetName").value(mark + " 0"));
        mvc.perform(get(audit).param("q", mark).param("targetType", "PRICE").with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].targetType").value("PRICE"));
        mvc.perform(get(audit).param("targetType", "PRICE").with(AdminTestTokens.admin(adminId)))
                .andExpect(jsonPath("$.content[*].targetType").value(Matchers.everyItem(Matchers.is("PRICE"))));
        mvc.perform(get(audit).with(seller(SellerKind.PRECIOUS, false).token())).andExpect(status().isForbidden());
    }
}
