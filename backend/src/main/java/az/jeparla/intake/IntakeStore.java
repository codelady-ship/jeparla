package az.jeparla.intake;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * The SQL of the catalog intake (V79). What waits is read from the uploads themselves, so a decision about a product
 * or a store changes the queue at once:
 *
 * <ul>
 *   <li>a product IN_REVIEW, since it was submitted;</li>
 *   <li>a DRAFT product with an original photo of a store that is still being checked, since its first photo: it
 *       cannot go to review yet. In a verified store a draft is the seller's own unfinished work;</li>
 *   <li>a single photo (product draft, #129) that no admin marked as prepared, since its upload.</li>
 * </ul>
 * Stores that are REJECTED or BLOCKED, and unpublished uploads of a REJECTED seller, wait for the seller, not for us.
 * AI images are never counted. Call inside a transaction, after the changes are flushed.
 */
@Repository
public class IntakeStore {

    private static final String ITEMS = """
            WITH items AS (
                SELECT p.store_id, p.id AS product_id, coalesce(i.photos, 0) AS photos,
                       CASE WHEN p.status = 'IN_REVIEW' THEN coalesce(p.submitted_at, p.updated_at)
                            ELSE greatest(p.submitted_at, i.first_photo) END AS since
                FROM products p
                JOIN stores s ON s.id = p.store_id
                LEFT JOIN LATERAL (
                    SELECT count(*) AS photos, min(pi.created_at) AS first_photo
                    FROM product_images pi WHERE pi.product_id = p.id AND NOT pi.ai_generated) i ON TRUE
                WHERE p.deleted_at IS NULL AND s.status IN ('PENDING', 'APPROVED')
                  AND (p.status = 'IN_REVIEW'
                       OR (p.status = 'DRAFT' AND i.photos > 0 AND s.seller_status <> 'REJECTED'
                           AND NOT (s.status = 'APPROVED' AND s.seller_status = 'VERIFIED')))
                UNION ALL
                SELECT d.store_id, NULL, 1, d.created_at
                FROM product_drafts d
                JOIN stores s ON s.id = d.store_id
                LEFT JOIN store_intakes n ON n.store_id = d.store_id
                WHERE d.image_key IS NOT NULL
                  AND s.status IN ('PENDING', 'APPROVED') AND s.seller_status <> 'REJECTED'
                  AND (n.photos_done_at IS NULL OR d.created_at > n.photos_done_at))
            """;

    private static final String WAITING = ITEMS + """
            SELECT s.id, s.name, s.status, s.seller_status, min(i.since) AS since, max(i.since) AS last_at,
                   sum(i.photos) AS photos, count(i.product_id) AS products,
                   count(*) FILTER (WHERE i.product_id IS NULL) AS single_photos
            FROM items i JOIN stores s ON s.id = i.store_id
            """;

    private final JdbcTemplate jdbc;

    public IntakeStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** What waits in one store; {@code photos} includes {@code singlePhotos}. */
    public record Waiting(long storeId, String storeName, String storeStatus, String sellerStatus, Instant since,
            Instant lastAt, long photos, long products, long singlePhotos) {
    }

    /** Stores with something waiting, the longest waiting first. */
    public List<Waiting> queue(int limit, long offset) {
        return jdbc.query(WAITING + " GROUP BY s.id ORDER BY min(i.since), s.id LIMIT ? OFFSET ?",
                IntakeStore::waiting, limit, offset);
    }

    public long countQueue() {
        return jdbc.queryForObject(ITEMS + " SELECT count(DISTINCT store_id) FROM items", Long.class);
    }

    /** What waits in {@code storeId}, or empty. */
    public Optional<Waiting> waiting(long storeId) {
        return jdbc.query(WAITING + " WHERE s.id = ? GROUP BY s.id", IntakeStore::waiting, storeId).stream()
                .findFirst();
    }

    /** Products of {@code storeId} that wait, the longest waiting first. */
    public List<Long> waitingProducts(long storeId, int limit) {
        return jdbc.queryForList(ITEMS + """
                SELECT product_id FROM items WHERE store_id = ? AND product_id IS NOT NULL
                ORDER BY since, product_id LIMIT ?
                """, Long.class, storeId, limit);
    }

    /** Original (not AI) photos of the store: on its products that are not deleted, and single photos. */
    public long originalPhotos(long storeId) {
        return jdbc.queryForObject("""
                SELECT (SELECT count(*) FROM product_images i JOIN products p ON p.id = i.product_id
                        WHERE p.store_id = ? AND p.deleted_at IS NULL AND NOT i.ai_generated)
                     + (SELECT count(*) FROM product_drafts d WHERE d.store_id = ? AND d.image_key IS NOT NULL)
                """, Long.class, storeId, storeId);
    }

    public void startBatch(long storeId, Instant now) {
        jdbc.update("""
                INSERT INTO store_intakes (store_id, batch_started_at) VALUES (?, ?)
                ON CONFLICT (store_id) DO UPDATE SET batch_started_at = EXCLUDED.batch_started_at
                """, storeId, Timestamp.from(now));
    }

    /**
     * Starts a batch only when the store never had one: uploads that waited already when this table was created (V79)
     * never went from "nothing waits" to "something waits" (#425).
     */
    public void startFirstBatch(long storeId, Instant now) {
        jdbc.update("""
                INSERT INTO store_intakes (store_id, batch_started_at) VALUES (?, ?)
                ON CONFLICT (store_id) DO UPDATE SET batch_started_at = EXCLUDED.batch_started_at
                WHERE store_intakes.batch_started_at IS NULL
                """, storeId, Timestamp.from(now));
    }

    /** Stores whose batch the admins have not heard of and may hear of now: see {@link #claimAdminNotice}. */
    public List<Long> adminNoticesDue(Instant notAfter) {
        return jdbc.queryForList("""
                SELECT store_id FROM store_intakes
                WHERE batch_started_at IS NOT NULL
                  AND (admins_notified_at IS NULL
                       OR (admins_notified_at < batch_started_at AND admins_notified_at <= ?))
                ORDER BY batch_started_at, store_id
                """, Long.class, Timestamp.from(notAfter));
    }

    /**
     * Records the notice to the admins; true when this call recorded it: the batch has none yet and the store's last
     * notice is not after {@code notAfter}.
     */
    public boolean claimAdminNotice(long storeId, Instant now, Instant notAfter) {
        return jdbc.update("""
                UPDATE store_intakes SET admins_notified_at = ?
                WHERE store_id = ? AND batch_started_at IS NOT NULL
                  AND (admins_notified_at IS NULL
                       OR (admins_notified_at < batch_started_at AND admins_notified_at <= ?))
                """, Timestamp.from(now), storeId, Timestamp.from(notAfter)) == 1;
    }

    /** Records the one notice about the store's photo count; true only the first time, whoever asks at once. */
    public boolean claimPhotoNotice(long storeId, Instant now) {
        return jdbc.update("""
                INSERT INTO store_intakes (store_id, photo_notice_at) VALUES (?, ?)
                ON CONFLICT (store_id) DO UPDATE SET photo_notice_at = EXCLUDED.photo_notice_at
                WHERE store_intakes.photo_notice_at IS NULL
                """, storeId, Timestamp.from(now)) == 1;
    }

    public boolean photoNoticeSent(long storeId) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM store_intakes WHERE store_id = ? AND photo_notice_at IS NOT NULL", Long.class,
                storeId) > 0;
    }

    /**
     * The single photos uploaded until {@code until} are prepared. Never moves back: an older page of another admin
     * must not put prepared photos in the queue again (#426).
     */
    public void photosDone(long storeId, long adminId, Instant until) {
        jdbc.update("""
                INSERT INTO store_intakes (store_id, photos_done_at, photos_done_by) VALUES (?, ?, ?)
                ON CONFLICT (store_id) DO UPDATE
                SET photos_done_at = EXCLUDED.photos_done_at, photos_done_by = EXCLUDED.photos_done_by
                WHERE store_intakes.photos_done_at IS NULL
                   OR store_intakes.photos_done_at < EXCLUDED.photos_done_at
                """, storeId, Timestamp.from(until), adminId);
    }

    /** Until when an admin marked the single photos as prepared, or empty. */
    public Optional<Instant> photosDoneAt(long storeId) {
        return jdbc.query("SELECT photos_done_at FROM store_intakes WHERE store_id = ? AND photos_done_at IS NOT NULL",
                (row, n) -> row.getTimestamp(1).toInstant(), storeId).stream().findFirst();
    }

    private static Waiting waiting(ResultSet row, int n) throws SQLException {
        return new Waiting(row.getLong("id"), row.getString("name"), row.getString("status"),
                row.getString("seller_status"), row.getTimestamp("since").toInstant(),
                row.getTimestamp("last_at").toInstant(), row.getLong("photos"), row.getLong("products"),
                row.getLong("single_photos"));
    }
}
