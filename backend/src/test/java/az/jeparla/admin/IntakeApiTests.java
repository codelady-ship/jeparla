package az.jeparla.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.intake.IntakeNoticeJob;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Catalog intake (V79): uploads of every store reach the admins, nothing of an unverified store is public or in
 * review, and the notices go out once. The support phone is not configured in this context.
 */
@AuthIntegrationTest
class IntakeApiTests extends MerchantApiTestBase {

    private static final String PRODUCTS = "/api/v1/merchant/products";
    private static final String DRAFTS = "/api/v1/merchant/drafts";
    private static final String MINE = "/api/v1/merchant/store/intake";
    private static final String QUEUE = "/api/v1/admin/intake";

    @Autowired
    private IntakeNoticeJob noticeJob;

    private long admin;

    @BeforeEach
    void anActiveAdmin() {
        admin = tx.execute(status -> data.admin().getId());
    }

    /** Other tests of this database count the active admins. */
    @AfterEach
    void noAdminLeft() {
        jdbc.update("DELETE FROM user_roles WHERE user_id = ?", admin);
    }

    private long notices(long userId, String kind) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ? AND kind = ?", Long.class,
                userId, kind);
    }

    /** The admin's notices about this store only: the job also tells of stores other tests left waiting. */
    private long uploadNotices(Seller seller) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ? AND kind = ? AND link = ?",
                Long.class, admin, "STORE_UPLOADS_ARRIVED", "/admin/intake/" + seller.storeId());
    }

    private String productStatus(long productId) {
        return jdbc.queryForObject("SELECT status FROM products WHERE id = ?", String.class, productId);
    }

    private ResultActions submit(Seller seller, long productId) throws Exception {
        return mvc.perform(json(patch(PRODUCTS + "/" + productId + "/status"), "{\"status\": \"IN_REVIEW\"}")
                .with(seller.token()));
    }

    private long draftWithPhoto(Seller seller) throws Exception {
        long productId = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "700.00"));
        attachPng(seller, productId);
        return productId;
    }

    /** Rows as an upload leaves them, without the rate limit of real uploads. */
    private void addPhotos(long productId, int count, boolean ai) {
        for (int i = 0; i < count; i++) {
            jdbc.update("""
                    INSERT INTO product_images (product_id, storage_key, width, height, content_type, size_bytes,
                                                ai_generated)
                    VALUES (?, ?, 800, 1000, 'image/png', 1024, ?)
                    """, productId, "test/" + UUID.randomUUID() + ".png", ai);
        }
    }

    private String stagedDraftPhoto(Seller seller) throws Exception {
        byte[] png = png(800, 1000);
        String key = JsonPath.read(body(mvc.perform(json(post(DRAFTS + "/uploads"),
                        "{\"kind\": \"PHOTO\", \"contentType\": \"image/png\", \"sizeBytes\": " + png.length + "}")
                .with(seller.token())).andExpect(status().isOk()).andReturn()), "$.key");
        storage.put(key, png, "image/png");
        return key;
    }

    private int keepDraft(Seller seller, String key) throws Exception {
        return mvc.perform(json(post(DRAFTS), "{\"key\": \"" + key + "\", \"kind\": \"PHOTO\"}")
                .with(seller.token())).andReturn().getResponse().getStatus();
    }

    @Test
    void onlyAdminsSeeTheQueue() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        for (String path : List.of(QUEUE, QUEUE + "/" + seller.storeId())) {
            mvc.perform(get(path)).andExpect(status().isUnauthorized());
            mvc.perform(get(path).with(seller.token())).andExpect(status().isForbidden());
            mvc.perform(get(path).with(buyer(newBuyer()))).andExpect(status().isForbidden());
        }
        mvc.perform(json(post(QUEUE + "/" + seller.storeId() + "/photos-done"),
                "{\"until\": \"2026-12-15T10:00:00Z\"}").with(seller.token())).andExpect(status().isForbidden());
        mvc.perform(get(MINE).with(buyer(newBuyer()))).andExpect(status().isForbidden());
        mvc.perform(get(QUEUE + "/999999999").with(AdminTestTokens.admin(admin))).andExpect(status().isNotFound());
    }

    @Test
    void uploadsOfAnUncheckedStoreReachTheAdminsOnceAndStayPrivate() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        long productId = draftWithPhoto(seller);
        attachPng(seller, productId);
        draftWithPhoto(seller);

        assertThat(notices(admin, "STORE_UPLOADS_ARRIVED")).as("one per batch, not per photo").isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT link FROM notifications WHERE user_id = ? AND kind = 'STORE_UPLOADS_ARRIVED'",
                String.class, admin))
                .isEqualTo("/admin/intake/" + seller.storeId());
        mvc.perform(get(QUEUE + "/" + seller.storeId()).with(AdminTestTokens.admin(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.storeStatus").value("PENDING"))
                .andExpect(jsonPath("$.intake.products").value(2))
                .andExpect(jsonPath("$.intake.photos").value(3))
                .andExpect(jsonPath("$.intake.overdue").value(false))
                .andExpect(jsonPath("$.products.length()").value(2))
                .andExpect(jsonPath("$.products[0].images.length()").value(2))
                .andExpect(jsonPath("$.products[0].variants[0].weightGrams").value("3.250"));
        mvc.perform(get(MINE).with(seller.token()))
                .andExpect(jsonPath("$.photoCount").value(3))
                .andExpect(jsonPath("$.products").value(2))
                .andExpect(jsonPath("$.readyBy").isNotEmpty())
                .andExpect(jsonPath("$.speedUp").isEmpty());
        assertThat(productStatus(productId)).isEqualTo("DRAFT");
    }

    @Test
    void theQueueShowsTheLongestWaitingStoreFirstAndWhatIsOverdue() throws Exception {
        Seller late = seller(SellerKind.PRECIOUS, true);
        long productId = draftWithPhoto(late);
        submit(late, productId).andExpect(jsonPath("$.status").value("IN_REVIEW"));
        // Older than anything else in this database.
        jdbc.update("UPDATE products SET submitted_at = TIMESTAMPTZ '2000-01-01 08:00Z' WHERE id = ?", productId);

        mvc.perform(get(QUEUE).with(AdminTestTokens.admin(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].storeId").value(late.storeId()))
                .andExpect(jsonPath("$.content[0].waitingSince").value("2000-01-01T08:00:00Z"))
                .andExpect(jsonPath("$.content[0].readyBy").value("2000-01-02T08:00:00Z"))
                .andExpect(jsonPath("$.content[0].overdue").value(true));
        mvc.perform(get(MINE).with(late.token())).andExpect(jsonPath("$.overdue").value(true));

        jdbc.update("UPDATE products SET status = 'APPROVED', published_at = now() WHERE id = ?", productId);
        mvc.perform(get(MINE).with(late.token()))
                .andExpect(jsonPath("$.waitingSince").isEmpty())
                .andExpect(jsonPath("$.products").value(0));
    }

    @Test
    void aDraftOfAVerifiedStoreWaitsForItsSellerNotForTheAdmins() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long productId = draftWithPhoto(seller);
        mvc.perform(get(MINE).with(seller.token())).andExpect(jsonPath("$.waitingSince").isEmpty());
        assertThat(notices(admin, "STORE_UPLOADS_ARRIVED")).isZero();
        submit(seller, productId).andExpect(status().isOk());
        assertThat(notices(admin, "STORE_UPLOADS_ARRIVED")).isEqualTo(1);
    }

    @Test
    void aProductSentDuringTheStoreCheckGoesToReviewOnlyAfterBothDecisions() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        long sent = draftWithPhoto(seller);
        long kept = draftWithPhoto(seller);
        submit(seller, sent).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.reviewRequestedAt").isNotEmpty());
        // Still not approvable: it is not in review.
        mvc.perform(json(post("/api/v1/admin/products/" + sent + "/decision"), "{\"decision\": \"APPROVE\"}")
                .with(AdminTestTokens.admin(admin))).andExpect(status().isConflict());

        mvc.perform(json(post("/api/v1/admin/stores/" + seller.storeId() + "/status"), "{\"status\": \"APPROVED\"}")
                .with(AdminTestTokens.admin(admin))).andExpect(status().isOk());
        assertThat(productStatus(sent)).as("the seller is not verified yet").isEqualTo("DRAFT");
        mvc.perform(json(post("/api/v1/admin/stores/" + seller.storeId() + "/seller-check"),
                "{\"decision\": \"VERIFIED\"}").with(AdminTestTokens.admin(admin))).andExpect(status().isOk());

        assertThat(productStatus(sent)).isEqualTo("IN_REVIEW");
        assertThat(productStatus(kept)).as("the seller did not send it").isEqualTo("DRAFT");
        assertThat(jdbc.queryForObject("SELECT review_requested_at IS NULL AND submitted_at IS NOT NULL"
                + " AND published_at IS NULL FROM products WHERE id = ?", Boolean.class, sent)).isTrue();
    }

    @Test
    void theSellerTakesTheRequestBack() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        long productId = draftWithPhoto(seller);
        submit(seller, productId).andExpect(status().isOk());
        mvc.perform(json(patch(PRODUCTS + "/" + productId + "/status"), "{\"status\": \"DRAFT\"}")
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewRequestedAt").isEmpty());
    }

    @Test
    void aRejectedSellerCannotSendAndLeavesTheQueue() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        long productId = draftWithPhoto(seller);
        jdbc.update("UPDATE stores SET seller_status = 'REJECTED' WHERE id = ?", seller.storeId());
        submit(seller, productId).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.seller_not_verified"));
        mvc.perform(get(QUEUE + "/" + seller.storeId()).with(AdminTestTokens.admin(admin)))
                .andExpect(jsonPath("$.intake").isEmpty())
                .andExpect(jsonPath("$.products.length()").value(0));
    }

    @Test
    void editingAnApprovedProductHidesItAndTellsTheAdmins() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long categoryId = category();
        long finenessId = fineness(Metal.GOLD);
        long productId = createProduct(seller, goldProduct(categoryId, finenessId, "700.00"));
        attachPng(seller, productId);
        jdbc.update("UPDATE products SET status = 'APPROVED', published_at = now() WHERE id = ?", productId);

        mvc.perform(json(put(PRODUCTS + "/" + productId),
                        goldProduct(categoryId, finenessId, "700.00").replace("Qızıl üzük", "Yeni qızıl üzük"))
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_REVIEW"));
        assertThat(notices(admin, "STORE_UPLOADS_ARRIVED")).isEqualTo(1);
    }

    @Test
    void singlePhotosWaitUntilAnAdminPreparedThem() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        assertThat(keepDraft(seller, stagedDraftPhoto(seller))).isLessThan(300);
        String detail = body(mvc.perform(get(QUEUE + "/" + seller.storeId()).with(AdminTestTokens.admin(admin)))
                .andExpect(jsonPath("$.intake.singlePhotos").value(1))
                .andExpect(jsonPath("$.intake.photos").value(1))
                .andExpect(jsonPath("$.singlePhotos[0].imageUrl").isNotEmpty()).andReturn());
        String seen = JsonPath.read(detail, "$.singlePhotos[0].createdAt");
        assertThat(keepDraft(seller, stagedDraftPhoto(seller))).isLessThan(300);

        // The photo that came after the admin looked keeps waiting.
        mvc.perform(json(post(QUEUE + "/" + seller.storeId() + "/photos-done"), "{\"until\": \"" + seen + "\"}")
                        .with(AdminTestTokens.admin(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.singlePhotos.length()").value(1));
        assertThat(notices(admin, "STORE_UPLOADS_ARRIVED")).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'INTAKE_PHOTOS_DONE'"
                + " AND target_id = ?", Long.class, String.valueOf(seller.storeId()))).isEqualTo(1);
    }

    /** Single photos as an upload leaves them, one second apart from {@code first} on. */
    private void addDrafts(Seller seller, int count, Instant first) {
        for (int i = 0; i < count; i++) {
            jdbc.update("""
                    INSERT INTO product_drafts (store_id, source, image_key, content_type, width, height, created_at)
                    VALUES (?, 'PHOTO', ?, 'image/jpeg', 800, 1000, ?)
                    """, seller.storeId(), "drafts/" + seller.storeId() + "/" + UUID.randomUUID() + ".jpg",
                    Timestamp.from(first.plusSeconds(i)));
        }
    }

    private String photosDone(Seller seller, String until) throws Exception {
        return body(mvc.perform(json(post(QUEUE + "/" + seller.storeId() + "/photos-done"),
                "{\"until\": \"" + until + "\"}").with(AdminTestTokens.admin(admin)))
                .andExpect(status().isOk()).andReturn());
    }

    @Test
    void anAdminMarksOnlyThePhotosThePageShowed() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Instant first = Instant.parse("2026-12-01T08:00:00Z");
        addDrafts(seller, 301, first);

        String detail = body(mvc.perform(get(QUEUE + "/" + seller.storeId()).with(AdminTestTokens.admin(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.intake.singlePhotos").value(301))
                .andExpect(jsonPath("$.singlePhotos.length()").value(300))
                .andExpect(jsonPath("$.singlePhotos[0].createdAt").value(first.toString())).andReturn());
        String after = photosDone(seller, JsonPath.read(detail, "$.singlePhotos[299].createdAt"));

        assertThat((int) JsonPath.read(after, "$.intake.singlePhotos")).as("the newest was not shown").isEqualTo(1);

        // Another admin's page from before: prepared photos stay prepared.
        String late = photosDone(seller, first.toString());
        assertThat((int) JsonPath.read(late, "$.intake.singlePhotos")).isEqualTo(1);
    }

    @Test
    void aBatchWithinTheHourIsToldWhenTheHourIsOver() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        assertThat(keepDraft(seller, stagedDraftPhoto(seller))).isLessThan(300);
        assertThat(uploadNotices(seller)).isEqualTo(1);
        photosDone(seller, Instant.now().toString());
        assertThat(keepDraft(seller, stagedDraftPhoto(seller))).isLessThan(300);
        assertThat(uploadNotices(seller)).as("too soon").isEqualTo(1);

        noticeJob.run(Instant.now());
        assertThat(uploadNotices(seller)).as("still too soon").isEqualTo(1);
        noticeJob.run(Instant.now().plus(Duration.ofMinutes(61)));
        noticeJob.run(Instant.now().plus(Duration.ofMinutes(200)));
        assertThat(uploadNotices(seller)).isEqualTo(2);
    }

    /** As an upload holds the store until it is saved, neither can miss what the other one did (#551). */
    @Test
    void markingThePhotosWaitsForAnUploadOfTheStore() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        assertThat(keepDraft(seller, stagedDraftPhoto(seller))).isLessThan(300);
        var response = tx.execute(status -> {
            jdbc.queryForList("SELECT id FROM stores WHERE id = ? FOR UPDATE", seller.storeId());
            var sent = send(json(post(QUEUE + "/" + seller.storeId() + "/photos-done"),
                    "{\"until\": \"" + Instant.now() + "\"}").with(AdminTestTokens.admin(admin)));
            awaitOneWaiting();
            return sent;
        });
        assertThat(response.get(30, TimeUnit.SECONDS).getStatus()).isEqualTo(200);
    }

    @Test
    void aStoreThatWaitedBeforeTheIntakeExistedIsTold() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        addDrafts(seller, 2, Instant.now().minus(Duration.ofDays(1)));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM store_intakes WHERE store_id = ?", Long.class,
                seller.storeId())).isZero();

        keepDraft(seller, stagedDraftPhoto(seller));
        keepDraft(seller, stagedDraftPhoto(seller));

        assertThat(notices(admin, "STORE_UPLOADS_ARRIVED")).isEqualTo(1);
    }

    @Test
    void thirtyOriginalPhotosGiveOneNoticeAlsoWhenUploadedAtOnce() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long productId = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "700.00"));
        addPhotos(productId, 26, false);
        addPhotos(productId, 10, true);
        keepDraft(seller, stagedDraftPhoto(seller));
        assertThat(notices(seller.userId(), "CATALOG_PHOTOS_REACHED")).as("27 originals, AI not counted").isZero();

        int uploads = 6;
        List<String> keys = new ArrayList<>();
        for (int i = 0; i < uploads; i++) {
            keys.add(stagedDraftPhoto(seller));
        }
        ExecutorService pool = Executors.newFixedThreadPool(uploads);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<Integer>> results = keys.stream().map(key -> pool.submit(() -> {
                start.await();
                return keepDraft(seller, key);
            })).toList();
            start.countDown();
            for (Future<Integer> result : results) {
                assertThat(result.get()).isLessThan(300);
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(notices(seller.userId(), "CATALOG_PHOTOS_REACHED")).isEqualTo(1);
        String text = jdbc.queryForObject(
                "SELECT body FROM notifications WHERE user_id = ? AND kind = 'CATALOG_PHOTOS_REACHED'", String.class,
                seller.userId());
        assertThat(text).contains("30").as("no phone configured").doesNotContain("WhatsApp", "{");
        assertThat(notices(admin, "STORE_UPLOADS_ARRIVED")).isEqualTo(1);
        mvc.perform(get(MINE).with(seller.token())).andExpect(jsonPath("$.photoCount").value(33));
    }

    private String stagedStudioPhoto(long productId) throws Exception {
        byte[] png = png(1600, 2000);
        String key = JsonPath.read(body(mvc.perform(json(post(QUEUE + "/products/" + productId + "/images/uploads"),
                        "{\"contentType\": \"image/png\", \"sizeBytes\": " + png.length + "}")
                .with(AdminTestTokens.admin(admin))).andExpect(status().isOk()).andReturn()), "$.key");
        storage.put(key, png, "image/png");
        return key;
    }

    /** #646: the team's photo comes first, and the product still waits for its review. */
    @Test
    void aStudioPhotoGoesBeforeTheSellersPhotosAndLeavesTheReviewAsItIs() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long productId = draftWithPhoto(seller);
        submit(seller, productId).andExpect(status().isOk());
        String path = QUEUE + "/products/" + productId + "/images";
        String key = stagedStudioPhoto(productId);
        String attach = "{\"key\": \"" + key + "\", \"aiGenerated\": true}";

        mvc.perform(json(post(path), attach).with(seller.token())).andExpect(status().isForbidden());
        mvc.perform(json(post(path), "{\"key\": \"" + key + "\"}").with(AdminTestTokens.admin(admin)))
                .andExpect(status().isBadRequest());
        // Twice: a double click adds it once.
        mvc.perform(json(post(path), attach).with(AdminTestTokens.admin(admin))).andExpect(status().isNoContent());
        mvc.perform(json(post(path), attach).with(AdminTestTokens.admin(admin))).andExpect(status().isNoContent());

        assertThat(jdbc.queryForList("SELECT ai_generated FROM product_images WHERE product_id = ? ORDER BY sort_order",
                Boolean.class, productId)).containsExactly(true, false);
        assertThat(jdbc.queryForObject("SELECT storage_key FROM product_images WHERE product_id = ? AND sort_order = 0",
                String.class, productId)).isEqualTo(key);
        assertThat(productStatus(productId)).isEqualTo("IN_REVIEW");
    }

    @Test
    void aPublishedProductGetsNoPhotoPastTheReview() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long productId = draftWithPhoto(seller);
        String key = stagedStudioPhoto(productId);
        jdbc.update("UPDATE products SET status = 'APPROVED', published_at = now() WHERE id = ?", productId);

        mvc.perform(json(post(QUEUE + "/products/" + productId + "/images"),
                        "{\"key\": \"" + key + "\", \"aiGenerated\": true}").with(AdminTestTokens.admin(admin)))
                .andExpect(status().isConflict());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM product_images WHERE product_id = ?", Long.class,
                productId)).isEqualTo(1);
    }
}
