package az.jeparla.skin;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The photos that wait for a skin mask, in {@code product_images.skin_*} (V116). Nothing puts a photo here: an
 * AI-made photo of an APPROVED product waits until it was looked at once, so photos from before #672 are done too.
 */
@Component
class SkinMaskQueue {

    static final int MAX_ATTEMPTS = 3;
    /** A mask takes seconds; a photo taken this long ago was cut off by a restart and is taken again. */
    static final Duration TAKEN_FOR = Duration.ofMinutes(30);
    /** Pause after a storage outage or a missing model. */
    static final Duration RETRY_AFTER = Duration.ofMinutes(5);

    private static final String WAITING = """
            FROM product_images i JOIN products p ON p.id = i.product_id
            WHERE i.ai_generated AND i.skin_checked_at IS NULL AND i.skin_attempts < ?
              AND (i.skin_next_at IS NULL OR i.skin_next_at <= ?)
              AND p.status = 'APPROVED' AND p.deleted_at IS NULL
            """;

    record Job(long imageId, long productId, long storeId, String storageKey) {
    }

    private final JdbcTemplate jdbc;
    private final Clock clock;

    SkinMaskQueue(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public boolean hasWork() {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 " + WAITING + ")", Boolean.class,
                MAX_ATTEMPTS, in(Duration.ZERO)));
    }

    /** Takes the next photo, new ones before repeated ones; several instances never take the same one. */
    @Transactional
    public Optional<Job> claim() {
        return jdbc.query("""
                UPDATE product_images t SET skin_attempts = t.skin_attempts + 1, skin_next_at = ?
                FROM (SELECT i.id, p.store_id
                """ + WAITING + """
                      ORDER BY i.skin_attempts, i.id DESC LIMIT 1 FOR UPDATE OF i SKIP LOCKED) next
                WHERE t.id = next.id
                RETURNING t.id, t.product_id, next.store_id, t.storage_key
                """, (rs, n) -> new Job(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getString(4)),
                in(TAKEN_FOR), MAX_ATTEMPTS, in(Duration.ZERO)).stream().findFirst();
    }

    /** Records the result, {@code maskKey} null for "no skin"; false when the photo was removed or done meanwhile. */
    @Transactional
    public boolean done(Job job, String maskKey) {
        return jdbc.update("UPDATE product_images SET skin_mask_key = ?, skin_checked_at = ?, skin_next_at = NULL"
                + " WHERE id = ? AND ai_generated AND skin_checked_at IS NULL", maskKey, in(Duration.ZERO),
                job.imageId()) == 1;
    }

    /** Back to the queue for later without costing an attempt: the server was at fault, not the photo. */
    @Transactional
    public void postpone(Job job) {
        jdbc.update("UPDATE product_images SET skin_attempts = greatest(skin_attempts - 1, 0), skin_next_at = ?"
                + " WHERE id = ? AND skin_checked_at IS NULL", in(RETRY_AFTER), job.imageId());
    }

    private Timestamp in(Duration time) {
        return Timestamp.from(clock.instant().plus(time));
    }
}
