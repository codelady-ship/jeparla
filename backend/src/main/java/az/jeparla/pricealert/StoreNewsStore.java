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

    private final JdbcTemplate jdbc;

    public StoreNewsStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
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
