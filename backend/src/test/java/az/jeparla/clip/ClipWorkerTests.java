package az.jeparla.clip;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import java.io.IOException;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** The queue of product clips (V89) on PostgreSQL, with a fake camera. */
@AuthIntegrationTest
class ClipWorkerTests extends MerchantApiTestBase {

    private static final byte[] CLIP = {1, 2, 3};

    @Autowired
    private ClipQueue queue;

    @Autowired
    private Clock clock;

    private final FakeMaker maker = new FakeMaker();
    private ClipWorker worker;
    private Seller seller;
    private long productId;
    private long original;
    private long studio;
    private long model;

    private static final class FakeMaker implements ClipMaker {
        private final List<List<Integer>> filmed = new ArrayList<>();
        private boolean available = true;
        private boolean broken;
        private Runnable during = () -> { };

        @Override
        public boolean prepare() {
            return available;
        }

        @Override
        public byte[] make(List<byte[]> photos) throws IOException {
            during.run();
            if (broken) {
                throw new IOException("no clip");
            }
            filmed.add(photos.stream().map(photo -> (int) photo[0]).toList());
            return CLIP;
        }

        @Override
        public void release() {
            // Nothing is held.
        }
    }

    /** A product with the model image as the cover, then studio, then the original, as the catalog shows them. */
    @BeforeEach
    void onlyThisProductWaits() throws Exception {
        jdbc.update("UPDATE products SET clip_next_at = now() + interval '1 year'");
        worker = worker(storage);
        seller = seller(SellerKind.FASHION, true);
        productId = createProduct(seller, beadsProduct(category(), "Muncuqlu bilərzik"));
        original = photo(1, 2, false, false);
        studio = photo(2, 1, true, false);
        model = photo(3, 0, true, true);
    }

    private ClipWorker worker(ObjectStorage from) {
        return new ClipWorker(new ClipProperties(true, "ffmpeg", 1, Path.of("unused")), queue, maker, from, clock);
    }

    /** A photo whose stored file is the single byte {@code mark}. */
    private long photo(int mark, int order, boolean ai, boolean onModel) throws Exception {
        long id = attachPng(seller, productId);
        jdbc.update("UPDATE product_images SET sort_order = ?, ai_generated = ?, on_model = ? WHERE id = ?", order, ai,
                onModel, id);
        storage.putPrivate("clips/photo", new byte[] {(byte) mark}, "image/png");
        storage.publishPrivate("clips/photo",
                jdbc.queryForObject("SELECT storage_key FROM product_images WHERE id = ?", String.class, id));
        return id;
    }

    private void approve() {
        jdbc.update("UPDATE products SET status = 'APPROVED', submitted_at = now(), published_at = now()"
                + " WHERE id = ?", productId);
    }

    private Map<String, Object> clip() {
        return jdbc.queryForMap("SELECT clip_status, clip_attempts, clip_key, clip_size_bytes, clip_ai_generated"
                + " FROM products WHERE id = ?", productId);
    }

    private void dueNow() {
        jdbc.update("UPDATE products SET clip_next_at = NULL WHERE id = ?", productId);
    }

    private void startedADayAgo() {
        jdbc.update("UPDATE products SET clip_started_at = clip_started_at - interval '25 hours' WHERE id = ?",
                productId);
    }

    private List<String> clipFiles() {
        return storage.publicKeys("products/" + seller.storeId() + "/" + productId + "/clip/");
    }

    private int notices(String kind) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE kind = ? AND (user_id = ? OR ? LIKE"
                + " 'ADMIN%')", Integer.class, kind, seller.userId(), kind);
    }

    @Test
    void anApprovedProductGetsOneClipOfOriginalStudioAndModel() throws Exception {
        assertThat(worker.run()).as("not approved yet").isZero();
        approve();

        assertThat(worker.run()).isEqualTo(1);
        assertThat(worker.run()).as("nothing changed").isZero();

        assertThat(maker.filmed).containsExactly(List.of(1, 2, 3));
        assertThat(clip()).containsEntry("clip_status", "READY").containsEntry("clip_size_bytes", 3L)
                .containsEntry("clip_ai_generated", true);
        String key = (String) clip().get("clip_key");
        assertThat(clipFiles()).containsExactly(key);
        String slug = jdbc.queryForObject("SELECT slug FROM products WHERE id = ?", String.class, productId);
        mvc.perform(get("/api/v1/products/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.video.url").value(org.hamcrest.Matchers.endsWith(key)))
                .andExpect(jsonPath("$.video.durationMs").value(15000))
                .andExpect(jsonPath("$.video.aiGenerated").value(true))
                .andExpect(jsonPath("$.video.fromPhotos").value(true));
        // The cabinet manages the seller's own video only.
        mvc.perform(get("/api/v1/merchant/products/" + productId).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.video").doesNotExist());
    }

    @Test
    void aProductWithAnUploadedVideoIsNotFilmed() {
        approve();
        jdbc.update("UPDATE products SET video_key = ?, video_content_type = 'video/mp4', video_size_bytes = 9,"
                + " video_duration_ms = 5000, video_width = 720, video_height = 900, video_ai_generated = false"
                + " WHERE id = ?", "products/" + seller.storeId() + "/" + productId + "/video/own.mp4", productId);

        assertThat(worker.run()).isZero();
    }

    @Test
    void aRemovedPhotoLeavesTheClipAtOnceAndANewClipIsMade() throws Exception {
        approve();
        worker.run();
        String old = (String) clip().get("clip_key");

        mvc.perform(delete("/api/v1/merchant/products/" + productId + "/images/" + model).with(seller.token()))
                .andExpect(status().isNoContent());

        assertThat(clip()).containsEntry("clip_key", null).containsEntry("clip_status", "PENDING");
        assertThat(storage.contains(old)).isFalse();
        assertThat(worker.run()).isEqualTo(1);
        assertThat(maker.filmed).containsExactly(List.of(1, 2, 3), List.of(1, 2));
        assertThat(clipFiles()).hasSize(1);
    }

    @Test
    void anotherPhotoReplacesTheClipAndItsFile() {
        approve();
        worker.run();
        String old = (String) clip().get("clip_key");
        // The studio image now counts as an on-model image and comes first.
        jdbc.update("UPDATE product_images SET on_model = TRUE, sort_order = -1 WHERE id = ?", studio);
        startedADayAgo();

        assertThat(worker.run()).isEqualTo(1);

        assertThat(maker.filmed.getLast()).containsExactly(1, 2);
        assertThat(clipFiles()).hasSize(1).doesNotContain(old);
    }

    @Test
    void aNewOrderOfTheSamePhotosIsFilmedOnceADay() throws Exception {
        approve();
        long second = photo(4, 3, false, false);
        approve();
        assertThat(worker.run()).isEqualTo(1);

        mvc.perform(json(put("/api/v1/merchant/products/" + productId + "/images/order"),
                "{\"imageIds\": [%d, %d, %d, %d]}".formatted(second, original, studio, model)).with(seller.token()))
                .andExpect(status().isOk());

        assertThat(worker.run()).as("no photo is new").isZero();
        assertThat(clip()).containsEntry("clip_status", "READY");
        startedADayAgo();
        assertThat(worker.run()).isEqualTo(1);
        assertThat(maker.filmed).containsExactly(List.of(1, 2, 3), List.of(4, 2, 3));
    }

    @Test
    void aNewPhotoIsFilmedWithoutThePause() throws Exception {
        approve();
        worker.run();
        photo(4, -1, false, false);
        approve();

        assertThat(worker.run()).isEqualTo(1);
        assertThat(maker.filmed.getLast()).containsExactly(4, 2, 3);
    }

    @Test
    void aPhotoOnlyInTheClipBeforeAFailedOneIsNotShownAfterItsRemoval() throws Exception {
        approve();
        worker.run();
        String old = (String) clip().get("clip_key");
        // Another studio image comes first, and the clip with it fails for good.
        photo(4, -1, true, false);
        jdbc.update("UPDATE products SET status = 'APPROVED' WHERE id = ?", productId);
        maker.broken = true;
        for (int attempt = 1; attempt <= 3; attempt++) {
            worker.run();
            dueNow();
        }
        assertThat(clip()).containsEntry("clip_status", "FAILED").containsEntry("clip_key", old);

        mvc.perform(delete("/api/v1/merchant/products/" + productId + "/images/" + studio).with(seller.token()))
                .andExpect(status().isNoContent());

        assertThat(clip()).containsEntry("clip_key", null).containsEntry("clip_status", "PENDING");
        assertThat(storage.contains(old)).isFalse();
    }

    @Test
    void aProductOfABlockedStoreWaits() {
        approve();
        jdbc.update("UPDATE stores SET status = 'BLOCKED' WHERE id = ?", seller.storeId());
        assertThat(worker.run()).isZero();

        jdbc.update("UPDATE stores SET status = 'APPROVED' WHERE id = ?", seller.storeId());
        assertThat(worker.run()).isEqualTo(1);
    }

    @Test
    void aPhotoRemovedWhileTheProductIsFilmedIsNeverShown() {
        approve();
        maker.during = () -> {
            maker.during = () -> { };
            tx.executeWithoutResult(status -> new PhotoClips(jdbc).keysForRemoval(productId, original));
            jdbc.update("UPDATE products SET status = 'IN_REVIEW' WHERE id = ?", productId);
        };

        assertThat(worker.run()).isZero();

        assertThat(clip()).containsEntry("clip_key", null).containsEntry("clip_status", "PENDING");
        assertThat(clipFiles()).isEmpty();
    }

    @Test
    void afterThreeFailuresOnlyTheAdminsAreTold() {
        tx.executeWithoutResult(status -> data.admin());
        approve();
        int before = notices("ADMIN_PHOTO_CLIP_FAILED");
        maker.broken = true;

        for (int attempt = 1; attempt <= 3; attempt++) {
            worker.run();
            assertThat(clip()).containsEntry("clip_attempts", attempt);
            assertThat(worker.run()).as("waits before the next attempt").isZero();
            assertThat(clip()).containsEntry("clip_attempts", attempt);
            dueNow();
        }
        worker.run();

        assertThat(clip()).containsEntry("clip_status", "FAILED").containsEntry("clip_attempts", 3);
        assertThat(notices("PHOTO_CLIP_FAILED")).isZero();
        assertThat(notices("ADMIN_PHOTO_CLIP_FAILED")).isGreaterThan(before);
    }

    private void failForGood() {
        approve();
        maker.broken = true;
        for (int attempt = 1; attempt <= 3; attempt++) {
            dueNow();
            worker.run();
        }
        assertThat(clip()).containsEntry("clip_status", "FAILED");
    }

    @Test
    void aFailedProductIsTriedAgainAfterAWeekWithoutAnotherNotice() {
        tx.executeWithoutResult(status -> data.admin());
        failForGood();
        int told = notices("ADMIN_PHOTO_CLIP_FAILED");
        assertThat(worker.run()).as("not before a week").isZero();

        jdbc.update("UPDATE products SET clip_next_at = clip_next_at - interval '7 days' WHERE id = ?", productId);
        worker.run();
        assertThat(clip()).containsEntry("clip_status", "FAILED").containsEntry("clip_attempts", 4);
        assertThat(notices("ADMIN_PHOTO_CLIP_FAILED")).isEqualTo(told);

        maker.broken = false;
        assertThat(worker.run()).as("a week again").isZero();
        jdbc.update("UPDATE products SET clip_next_at = clip_next_at - interval '7 days' WHERE id = ?", productId);
        assertThat(worker.run()).isEqualTo(1);
        assertThat(clip()).containsEntry("clip_status", "READY");
    }

    @Test
    void aNewPhotoOfAFailedProductDoesNotWaitAWeek() throws Exception {
        failForGood();
        maker.broken = false;
        photo(4, -1, false, false);
        approve();
        assertThat(worker.run()).isEqualTo(1);
        assertThat(clip()).containsEntry("clip_status", "READY").containsEntry("clip_attempts", 1);
    }

    @Test
    void aStorageOutageCostsNoAttemptAndNobodyIsTold() {
        approve();
        int before = notices("ADMIN_PHOTO_CLIP_FAILED");
        ObjectStorage down = mock(ObjectStorage.class);
        when(down.readPublic(any(), anyInt())).thenThrow(new IllegalStateException("no connection"));

        for (int i = 0; i < 4; i++) {
            assertThat(worker(down).run()).isZero();
            assertThat(clip()).containsEntry("clip_status", "PENDING").containsEntry("clip_attempts", 0);
            dueNow();
        }

        assertThat(worker.run()).isEqualTo(1);
        assertThat(notices("ADMIN_PHOTO_CLIP_FAILED")).isEqualTo(before);
    }

    @Test
    void aMissingProgramCostsNoAttempt() {
        approve();
        maker.available = false;

        assertThat(worker.run()).isZero();

        assertThat(clip()).containsEntry("clip_status", "PENDING").containsEntry("clip_attempts", 0);
    }

    @Test
    void aProductLeftByARestartIsTakenAgain() {
        approve();
        jdbc.update("UPDATE products SET clip_status = 'RUNNING', clip_attempts = 1,"
                + " clip_image_ids = ARRAY[?, ?, ?]::bigint[], clip_started_at = now() - interval '1 hour'"
                + " WHERE id = ?", original, studio, model, productId);

        worker.run();
        dueNow();
        worker.run();

        assertThat(clip()).containsEntry("clip_status", "READY").containsEntry("clip_attempts", 2);
    }
}
