package az.jeparla.skin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import java.io.IOException;
import java.nio.file.Path;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

/** The queue of skin masks (V116) on PostgreSQL, with fake models. */
@AuthIntegrationTest
class SkinMaskWorkerTests extends MerchantApiTestBase {

    private static final byte[] MASK = {7, 7, 7};

    @Autowired
    private SkinMaskQueue queue;

    @Autowired
    private Clock clock;

    private final FakeMaker maker = new FakeMaker();
    private SkinMaskWorker worker;
    private Seller seller;
    private long productId;
    private long real;
    private long model;

    private static final class FakeMaker implements SkinMaskMaker {
        private int looks;
        private boolean available = true;
        private boolean broken;
        private boolean skin = true;
        private Runnable during = () -> { };

        @Override
        public boolean prepare() {
            return available;
        }

        @Override
        public Optional<byte[]> make(byte[] photo) throws IOException {
            looks++;
            during.run();
            if (broken) {
                throw new IOException("no mask");
            }
            return skin ? Optional.of(MASK) : Optional.empty();
        }

        @Override
        public void release() {
            // Nothing is held.
        }
    }

    /** An approved product with a real photo and an AI one; no other photo waits. */
    @BeforeEach
    void onlyThisProductWaits() throws Exception {
        jdbc.update("UPDATE product_images SET skin_next_at = now() + interval '1 year' WHERE skin_checked_at IS NULL");
        jdbc.update("UPDATE sample_images SET skin_next_at = now() + interval '1 year' WHERE skin_checked_at IS NULL");
        worker = worker(storage);
        seller = seller(SellerKind.FASHION, true);
        productId = createProduct(seller, beadsProduct(category(), "Mirvari boyunbağı"));
        real = attachPng(seller, productId);
        model = attachPng(seller, productId);
        jdbc.update("UPDATE product_images SET ai_generated = TRUE WHERE id = ?", model);
        jdbc.update("UPDATE products SET status = 'APPROVED', submitted_at = now(), published_at = now() WHERE id = ?",
                productId);
    }

    private SkinMaskWorker worker(ObjectStorage from) {
        return new SkinMaskWorker(new SkinToneProperties(true, 1, Path.of("unused")), queue, maker, from, clock);
    }

    private Map<String, Object> row(long imageId) {
        return jdbc.queryForMap("SELECT skin_mask_key, skin_checked_at, skin_attempts FROM product_images WHERE id = ?",
                imageId);
    }

    private void dueNow() {
        jdbc.update("UPDATE product_images SET skin_next_at = NULL WHERE id = ?", model);
    }

    private List<String> files() {
        return storage.publicKeys("products/" + seller.storeId() + "/" + productId + "/skin/");
    }

    @Test
    void onlyTheAiPhotoGetsAMaskAndTheProductPageHasItsAddress() throws Exception {
        assertThat(worker.run()).isEqualTo(1);
        assertThat(worker.run()).as("looked at once").isZero();

        assertThat(maker.looks).isEqualTo(1);
        String key = (String) row(model).get("skin_mask_key");
        assertThat(files()).containsExactly(key);
        assertThat(row(real)).containsEntry("skin_mask_key", null).containsEntry("skin_checked_at", null);
        String slug = jdbc.queryForObject("SELECT slug FROM products WHERE id = ?", String.class, productId);
        mvc.perform(get("/api/v1/products/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.images[?(@.aiGenerated == true)].skinMask")
                        .value(org.hamcrest.Matchers.contains(org.hamcrest.Matchers.endsWith(key))))
                .andExpect(jsonPath("$.images[?(@.aiGenerated == false)].skinMask").isEmpty());
    }

    @Test
    void aPhotoOfARealPersonCannotHaveAMask() {
        assertThatThrownBy(() -> jdbc.update("UPDATE product_images SET skin_mask_key = 'x', skin_checked_at = now()"
                + " WHERE id = ?", real)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void aProductThatIsNotApprovedWaits() {
        jdbc.update("UPDATE products SET status = 'DRAFT' WHERE id = ?", productId);

        assertThat(worker.run()).isZero();
        assertThat(maker.looks).isZero();
    }

    @Test
    void aPhotoWithoutSkinIsNotLookedAtAgain() {
        maker.skin = false;

        assertThat(worker.run()).isZero();
        assertThat(worker.run()).isZero();

        assertThat(maker.looks).isEqualTo(1);
        assertThat(row(model)).containsEntry("skin_mask_key", null).doesNotContainEntry("skin_checked_at", null);
        assertThat(files()).isEmpty();
    }

    @Test
    void aFailedPhotoIsTriedThreeTimes() {
        maker.broken = true;
        for (int i = 0; i < 5; i++) {
            worker.run();
            dueNow();
        }
        assertThat(maker.looks).isEqualTo(SkinMaskQueue.MAX_ATTEMPTS);
        assertThat(row(model)).containsEntry("skin_checked_at", null);
    }

    @Test
    void aStorageOutageOrAMissingModelCostsNoAttempt() {
        ObjectStorage down = mock(ObjectStorage.class);
        when(down.readPublic(any(), anyInt())).thenThrow(new IllegalStateException("down"));
        assertThat(worker(down).run()).isZero();
        assertThat(row(model)).containsEntry("skin_attempts", 0);

        dueNow();
        maker.available = false;
        assertThat(worker(storage).run()).isZero();
        assertThat(row(model)).containsEntry("skin_attempts", 0);
    }

    @Test
    void aRemovedPhotoTakesItsMaskWithIt() throws Exception {
        worker.run();
        assertThat(files()).hasSize(1);

        mvc.perform(delete("/api/v1/merchant/products/" + productId + "/images/" + model).with(seller.token()))
                .andExpect(status().isNoContent());

        assertThat(files()).isEmpty();
    }

    /** #742: a prepared page has the slider too, on its AI photo only. */
    @Test
    void anAiPhotoOfAPreparedPageGetsAMask() throws Exception {
        worker.run();
        long page = jdbc.queryForObject("INSERT INTO sample_stores (slug, name, instagram, seller_kind, status)"
                + " VALUES ('maska-sinagi', 'Maska', 'maska.sinagi', 'PRECIOUS', 'OPEN') RETURNING id", Long.class);
        try {
            long product = jdbc.queryForObject("INSERT INTO sample_products (sample_store_id, ref, name_az)"
                    + " VALUES (?, '01', 'Sep') RETURNING id", Long.class, page);
            for (boolean ai : new boolean[] {true, false}) {
                String key = "samples/" + page + "/" + ai + ".png";
                storage.putPrivate(key, MASK, "image/png");
                storage.publishPrivate(key, key);
                jdbc.update("INSERT INTO sample_images (sample_product_id, position, sha256, storage_key, content_type,"
                        + " width, height, ai_generated) VALUES (?, 0, ?, ?, 'image/png', 10, 10, ?)", product,
                        String.valueOf(ai), key, ai);
            }
            jdbc.update("UPDATE sample_products SET hidden_by = 'ADMIN' WHERE id = ?", product);
            assertThat(worker.run()).as("a hidden product waits").isZero();
            jdbc.update("UPDATE sample_products SET hidden_by = NULL WHERE id = ?", product);
            assertThat(worker.run()).isEqualTo(1);
            assertThat(worker.run()).isZero();

            List<String> masks = storage.publicKeys("samples/" + page + "/skin/");
            assertThat(masks).hasSize(1);
            mvc.perform(get("/api/v1/sample-stores/maska-sinagi")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.products[0].images[0].skinMask")
                            .value(org.hamcrest.Matchers.endsWith(masks.getFirst())))
                    .andExpect(jsonPath("$.products[0].images[1].skinMask").doesNotExist());
        } finally {
            jdbc.update("DELETE FROM sample_stores WHERE id = ?", page);
        }
    }

    @Test
    void aPhotoRemovedMeanwhileLeavesNoFile() {
        maker.during = () -> jdbc.update("DELETE FROM product_images WHERE id = ?", model);

        assertThat(worker.run()).isZero();
        assertThat(files()).isEmpty();
    }
}
