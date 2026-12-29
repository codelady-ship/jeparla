package az.jeparla.sample;

import az.jeparla.common.storage.ObjectStorage;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Files of the sample pages that nothing points at (V111, #657): each has a row until it is deleted, so a file the storage
 * did not delete at once is tried again by {@link SampleCleanupJob}.
 */
@Component
class SampleFileDeletions {

    /** Longer than checking and publishing one file takes. */
    private static final Duration PUBLISHING = Duration.ofHours(1);
    private static final int BATCH = 200;

    private static final Logger log = LoggerFactory.getLogger(SampleFileDeletions.class);

    private final JdbcTemplate jdbc;
    private final ObjectStorage storage;
    private final Clock clock;
    /** Its own transaction: also used right after another one was committed. */
    private final TransactionTemplate tx;

    SampleFileDeletions(JdbcTemplate jdbc, ObjectStorage storage, Clock clock,
            PlatformTransactionManager transactions) {
        this.jdbc = jdbc;
        this.storage = storage;
        this.clock = clock;
        this.tx = new TransactionTemplate(transactions);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Before the file is published: whatever happens next, it is saved ({@link #saved}) or deleted. */
    void publishing(String key, boolean privateToo) {
        tx.executeWithoutResult(status -> add(key, privateToo, clock.instant().plus(PUBLISHING)));
    }

    /**
     * In the transaction that saves the photo or video of the file.
     *
     * @return false when the file was given up meanwhile: it must not be saved
     */
    boolean saved(String key) {
        return jdbc.update("DELETE FROM sample_file_deletions WHERE storage_key = ?", key) == 1;
    }

    /** In the transaction that deletes the photo or video of the file. */
    void removed(String key, boolean privateToo) {
        add(key, privateToo, clock.instant());
    }

    private void add(String key, boolean privateToo, Instant notBefore) {
        jdbc.update("""
                INSERT INTO sample_file_deletions (storage_key, private_too, not_before) VALUES (?, ?, ?)
                ON CONFLICT (storage_key) DO UPDATE
                SET private_too = excluded.private_too, not_before = excluded.not_before
                """, key, privateToo, Timestamp.from(notBefore));
    }

    /** Files whose deletion is due and did not work yet. */
    List<String> due() {
        return jdbc.queryForList("SELECT storage_key FROM sample_file_deletions WHERE not_before <= ?"
                + " ORDER BY not_before, storage_key LIMIT " + BATCH, String.class, Timestamp.from(clock.instant()));
    }

    /**
     * Deletes the file if it still has a row and nothing points at it (the same upload attached twice). A storage error
     * keeps the row for the job.
     *
     * @return false when the storage did not delete it
     */
    boolean delete(String key) {
        try {
            tx.executeWithoutResult(status -> {
                List<Boolean> row = jdbc.queryForList(
                        "SELECT private_too FROM sample_file_deletions WHERE storage_key = ? FOR UPDATE", Boolean.class,
                        key);
                if (row.isEmpty()) {
                    return;
                }
                if (!inUse(key)) {
                    storage.delete(key);
                    if (row.getFirst()) {
                        storage.deletePrivate(key);
                    }
                }
                jdbc.update("DELETE FROM sample_file_deletions WHERE storage_key = ?", key);
            });
            return true;
        } catch (RuntimeException e) {
            log.warn("Could not delete the sample file {}, it is tried again later: {}", key, e.toString());
            return false;
        }
    }

    private boolean inUse(String key) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM sample_images WHERE storage_key = ?)
                    OR EXISTS (SELECT 1 FROM sample_videos WHERE storage_key = ?)
                    OR EXISTS (SELECT 1 FROM product_images WHERE storage_key = ?)
                    OR EXISTS (SELECT 1 FROM products WHERE video_key = ?)
                """, Boolean.class, key, key, key, key));
    }
}
