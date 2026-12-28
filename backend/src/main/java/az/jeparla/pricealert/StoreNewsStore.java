package az.jeparla.pricealert;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * The SQL of store news (#365): who likes a store (a product of it in their favourites) and the last notice per
 * buyer and store. Call inside a transaction.
 */
@Repository
public class StoreNewsStore {

    /** Most buyers told about one new product; the rest hear about the store's next one. */
    static final int MAX_RECIPIENTS = 5000;

    /** A product published for the first time whose notices were not sent yet (V96). */
    public record Queued(long productId, long storeId) {
    }

    private final JdbcTemplate jdbc;

    public StoreNewsStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Remembers that the notices about the product are still to be sent. */
    public void enqueue(long productId, long storeId, Instant now) {
        jdbc.update("""
                INSERT INTO store_news_queue (product_id, store_id, published_at) VALUES (?, ?, ?)
                ON CONFLICT (product_id) DO NOTHING
                """, productId, storeId, Timestamp.from(now));
    }

    /** Products that wait, the first published first. */
    public List<Queued> queued(int limit) {
        return jdbc.query("SELECT product_id, store_id FROM store_news_queue ORDER BY published_at, product_id LIMIT ?",
                (rs, i) -> new Queued(rs.getLong("product_id"), rs.getLong("store_id")), limit);
    }

    /** Takes the product out of the queue; false when it is not there (another transaction handled it). */
    public boolean dequeue(long productId) {
        return jdbc.update("DELETE FROM store_news_queue WHERE product_id = ?", productId) == 1;
    }

    /** Forgets products that wait since before {@code before}; returns how many. */
    public int dropQueuedBefore(Instant before) {
        return jdbc.update("DELETE FROM store_news_queue WHERE published_at < ?", Timestamp.from(before));
    }

    /**
     * Buyers with another product of {@code storeId} in their favourites who did not turn store news off and were
     * not told about this store after {@code since}; never the store's owner.
     */
    public List<Long> fans(long storeId, long productId, Instant since) {
        return jdbc.queryForList("""
                SELECT DISTINCT f.user_id
                FROM favorites f
                JOIN products p ON p.id = f.product_id
                JOIN stores st ON st.id = p.store_id
                LEFT JOIN price_alert_settings s ON s.user_id = f.user_id
                LEFT JOIN store_news_notices n ON n.user_id = f.user_id AND n.store_id = p.store_id
                WHERE p.store_id = ? AND p.id <> ? AND f.user_id <> st.owner_id
                  AND coalesce(s.store_news_enabled, TRUE)
                  AND (n.notified_at IS NULL OR n.notified_at <= ?)
                ORDER BY f.user_id
                LIMIT ?
                """, Long.class, storeId, productId, Timestamp.from(since), MAX_RECIPIENTS);
    }

    /**
     * Records the notice of {@code userId} about {@code storeId} unless one was recorded after {@code since}; true
     * when this call recorded it, so two approvals at the same time tell a buyer only once.
     */
    public boolean claim(long userId, long storeId, Instant now, Instant since) {
        return jdbc.update("""
                INSERT INTO store_news_notices (user_id, store_id, notified_at) VALUES (?, ?, ?)
                ON CONFLICT (user_id, store_id) DO UPDATE SET notified_at = EXCLUDED.notified_at
                WHERE store_news_notices.notified_at <= ?
                """, userId, storeId, Timestamp.from(now), Timestamp.from(since)) == 1;
    }
}
