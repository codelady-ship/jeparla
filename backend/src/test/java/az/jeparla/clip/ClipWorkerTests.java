package az.jeparla.clip;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import java.io.IOException;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** The queue of photo clips (V78) on PostgreSQL, with a fake camera. */
@AuthIntegrationTest
class ClipWorkerTests extends MerchantApiTestBase {

    private static final byte[] CLIP = {1, 2, 3};

    @Autowired
    private ClipQueue queue;

    private final FakeMaker maker = new FakeMaker();
    private ClipWorker worker;
    private Seller seller;
    private long productId;

    private static final class FakeMaker implements ClipMaker {
        private boolean available = true;
        private boolean broken;
        private Runnable during = () -> { };

        @Override
        public boolean prepare() {
            return available;
        }

        @Override
        public byte[] make(byte[] photo) throws IOException {
            during.run();
            if (broken) {
                throw new IOException("no clip");
            }
            return CLIP;
        }

        @Override
        public void release() {
            // Nothing is held.
        }
    }

    @BeforeEach
    void onlyThisProductWaits() throws Exception {
        jdbc.update("UPDATE product_images SET clip_status = 'FAILED' WHERE clip_status IN ('PENDING', 'RUNNING')");
        worker = new ClipWorker(new ClipProperties(true, "ffmpeg", 1, Path.of("unused")), queue, maker, storage);
        seller = seller(SellerKind.FASHION, false);
        productId = createProduct(seller, beadsProduct(category(), "Muncuqlu bilərzik"));
    }

    private Map<String, Object> clip(long imageId) {
        return jdbc.queryForMap("SELECT clip_status, clip_attempts, clip_key, clip_size_bytes FROM product_images"
                + " WHERE id = ?", imageId);
    }

    private int notices(String kind) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE kind = ? AND (user_id = ? OR ? LIKE"
                + " 'ADMIN%')", Integer.class, kind, seller.userId(), kind);
    }

    @Test
    void everyPhotoGetsItsClipAndLosesItWithThePhoto() throws Exception {
        long first = attachPng(seller, productId);
        long second = attachPng(seller, productId);

        assertThat(worker.run()).isEqualTo(2);

        String key = (String) clip(first).get("clip_key");
        assertThat(clip(first)).containsEntry("clip_status", "READY").containsEntry("clip_size_bytes", 3L);
        assertThat(clip(second)).containsEntry("clip_status", "READY");
        assertThat(key).startsWith("products/" + seller.storeId() + "/" + productId + "/clip/").endsWith(".mp4");
        assertThat(storage.contains(key)).isTrue();
        mvc.perform(get("/api/v1/merchant/products/" + productId).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.images[0].clipStatus").value("READY"))
                .andExpect(jsonPath("$.images[0].clipUrl").value(org.hamcrest.Matchers.endsWith(key)));

        mvc.perform(delete("/api/v1/merchant/products/" + productId + "/images/" + first).with(seller.token()))
                .andExpect(status().isNoContent());
        assertThat(storage.contains(key)).isFalse();
        assertThat(worker.run()).isZero();
    }

    @Test
    void aPhotoRemovedWhileItIsFilmedLeavesNoFile() throws Exception {
        long image = attachPng(seller, productId);
        maker.during = () -> jdbc.update("DELETE FROM product_images WHERE id = ?", image);

        assertThat(worker.run()).isZero();

        assertThat(storage.publicKeys("products/" + seller.storeId() + "/" + productId + "/clip/")).isEmpty();
    }

    @Test
    void afterThreeFailuresTheSellerAndTheAdminsAreToldOnceAndThePhotoStays() throws Exception {
        tx.executeWithoutResult(status -> data.admin());
        long first = attachPng(seller, productId);
        attachPng(seller, productId);
        int adminBefore = notices("ADMIN_PHOTO_CLIP_FAILED");
        maker.broken = true;

        worker.run();

        assertThat(clip(first)).containsEntry("clip_status", "FAILED").containsEntry("clip_attempts", 3)
                .containsEntry("clip_key", null);
        assertThat(notices("PHOTO_CLIP_FAILED")).isEqualTo(1);
        assertThat(notices("ADMIN_PHOTO_CLIP_FAILED")).isGreaterThan(adminBefore);
        mvc.perform(get("/api/v1/merchant/products/" + productId).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.images.length()").value(2));
    }

    @Test
    void aMissingProgramCostsNoAttempt() throws Exception {
        long image = attachPng(seller, productId);
        maker.available = false;

        assertThat(worker.run()).isZero();

        assertThat(clip(image)).containsEntry("clip_status", "PENDING").containsEntry("clip_attempts", 0);
    }

    @Test
    void aPhotoLeftByARestartIsTakenAgain() throws Exception {
        long image = attachPng(seller, productId);
        jdbc.update("UPDATE product_images SET clip_status = 'RUNNING', clip_attempts = 1,"
                + " clip_started_at = now() - interval '1 hour' WHERE id = ?", image);

        assertThat(worker.run()).isEqualTo(1);

        assertThat(clip(image)).containsEntry("clip_status", "READY").containsEntry("clip_attempts", 2);
    }
}
