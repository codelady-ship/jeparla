package az.jeparla.post;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.jeparla.post.dto.StorePostRequest;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

/**
 * The hard limits of a store post (#349) are written three times: the API check ({@link MerchantPostService}), the
 * database ({@code V72__store_posts.sql}) and the cabinet (frontend/src/lib/merchant/posts.ts). This keeps the
 * first two in step without a database.
 */
class StorePostLimitsTests {

    private static String migration() throws IOException {
        try (InputStream in = new ClassPathResource("db/migration/V72__store_posts.sql").getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @Test
    void theLimitsAreTheOnesTheMerchantGuideNames() {
        assertThat(MerchantPostService.MAX_PHOTOS).isEqualTo(10);
        assertThat(MerchantPostService.PHOTO_MAX_BYTES).isEqualTo(15L * 1024 * 1024);
        assertThat(MerchantPostService.VIDEO_MAX_BYTES).isEqualTo(30L * 1024 * 1024);
        assertThat(MerchantPostService.VIDEO_MIN_SECONDS).isEqualTo(15);
        assertThat(MerchantPostService.VIDEO_MAX_SECONDS).isEqualTo(60);
        assertThat(MerchantPostService.MIN_DURATION_MS).isEqualTo(14_500);
        assertThat(MerchantPostService.MAX_DURATION_MS).isEqualTo(60_500);
        assertThat(StorePostRequest.MAX_CAPTION).isEqualTo(300);
    }

    @Test
    void theDatabaseChecksTheSameLimits() throws IOException {
        String sql = migration();
        assertThat(sql).contains("THEN " + MerchantPostService.VIDEO_MAX_BYTES + " ELSE "
                + MerchantPostService.PHOTO_MAX_BYTES + " END");
        assertThat(sql).contains("duration_ms BETWEEN " + MerchantPostService.MIN_DURATION_MS + " AND "
                + MerchantPostService.MAX_DURATION_MS);
        assertThat(sql).contains("sort_order BETWEEN 0 AND " + (MerchantPostService.MAX_PHOTOS - 1));
        assertThat(sql).contains("char_length(caption) BETWEEN 1 AND " + StorePostRequest.MAX_CAPTION);
    }

    @Test
    void quotasMustBeConsistent() {
        assertThat(new StorePostProperties(60, 10).maxVideosPerStore()).isEqualTo(10);
        assertThatThrownBy(() -> new StorePostProperties(5, 6)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new StorePostProperties(-1, 0)).isInstanceOf(IllegalArgumentException.class);
    }
}
