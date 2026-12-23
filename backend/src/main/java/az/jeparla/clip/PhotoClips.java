package az.jeparla.clip;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** What the code that removes photos needs to know about their clips. */
@Component
public class PhotoClips {

    private final JdbcTemplate jdbc;

    PhotoClips(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * The clip files a photo is in, for a photo that is about to be removed: the product's clip (V89), which is
     * taken off the page and made again from the photos that stay, and the photo's own old clip (V78). Locks the
     * product's row, so a clip that gets ready at this moment is either seen here or refused and deleted by the
     * worker.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<String> keysForRemoval(long productId, long imageId) {
        List<String> keys = new ArrayList<>(jdbc.queryForList("SELECT clip_key FROM products WHERE id = ?"
                + " AND (? = ANY (clip_image_ids) OR ? = ANY (clip_key_image_ids)) FOR UPDATE", String.class, productId,
                imageId, imageId));
        jdbc.update("""
                UPDATE products
                SET clip_status = 'PENDING', clip_image_ids = NULL, clip_attempts = 0, clip_next_at = NULL,
                    clip_key = NULL, clip_key_image_ids = NULL, clip_size_bytes = NULL, clip_ai_generated = NULL
                WHERE id = ? AND (? = ANY (clip_image_ids) OR ? = ANY (clip_key_image_ids))
                """, productId, imageId, imageId);
        keys.addAll(jdbc.queryForList("SELECT clip_key FROM product_images WHERE id = ?", String.class, imageId));
        keys.removeIf(Objects::isNull);
        return keys;
    }
}
