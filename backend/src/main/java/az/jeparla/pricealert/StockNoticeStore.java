package az.jeparla.pricealert;

import az.jeparla.product.StockStatus;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * The SQL of the stock-notice job (#360, V80): the queue of availability changes, who watches a product and what each
 * buyer was told last. Call inside a transaction.
 */
@Repository
public class StockNoticeStore {

    /** One availability change of a variant; {@code previous} is null when the variant was not there before. */
    public record Change(long id, long productId, long variantId, StockStatus previous, Instant createdAt) {
    }

    /**
     * A buyer with the product in the cart or favourites; {@code told} is the stock they know of since {@code toldAt}
     * or null, {@code priceToday} whether they already got a price notice on it today.
     */
    public record Watcher(long userId, Instant addedAt, StockStatus told, Instant toldAt, boolean priceToday) {
    }

    private final NamedParameterJdbcTemplate jdbc;

    public StockNoticeStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Products whose last change is not younger than {@code cutoff}, the longest waiting first. */
    public List<Long> changedProducts(Instant cutoff, int limit) {
        return jdbc.queryForList("""
                SELECT product_id FROM stock_changes GROUP BY product_id
                HAVING max(created_at) <= :cutoff ORDER BY min(id) LIMIT :limit
                """, Map.of("cutoff", Timestamp.from(cutoff), "limit", limit), Long.class);
    }

    /** The waiting changes of the products, oldest first. */
    public List<Change> changes(Collection<Long> productIds) {
        return jdbc.query("""
                SELECT id, product_id, variant_id, previous_status, created_at FROM stock_changes
                WHERE product_id IN (:products) ORDER BY id
                """, Map.of("products", productIds), (rs, i) -> new Change(rs.getLong("id"), rs.getLong("product_id"),
                        rs.getLong("variant_id"), status(rs, "previous_status"), instant(rs, "created_at")));
    }

    /** Takes handled changes off the queue. */
    public void deleteChanges(Collection<Long> ids) {
        jdbc.update("DELETE FROM stock_changes WHERE id IN (:ids)", Map.of("ids", ids));
    }

    /** The stock of the product's live variants now, by variant id. */
    public Map<Long, StockStatus> variantStatuses(long productId) {
        Map<Long, StockStatus> statuses = new HashMap<>();
        jdbc.query("SELECT id, stock_status FROM product_variants WHERE product_id = :product AND deleted_at IS NULL",
                Map.of("product", productId), rs -> {
                    statuses.put(rs.getLong("id"), status(rs, "stock_status"));
                });
        return statuses;
    }

    /** Buyers with the product in the cart or favourites, one row per buyer with the later of the two dates. */
    public List<Watcher> watchers(long productId, Instant today) {
        return jdbc.query("""
                SELECT w.user_id, w.added_at, n.status, n.notified_at,
                       EXISTS (SELECT 1 FROM price_drop_notices d WHERE d.user_id = w.user_id
                                  AND d.product_id = :product AND d.notified_at >= :today)
                           OR EXISTS (SELECT 1 FROM price_alerts a WHERE a.user_id = w.user_id
                                         AND a.product_id = :product AND a.notified_at >= :today) AS price_today
                FROM (SELECT user_id, max(created_at) AS added_at
                      FROM (SELECT user_id, created_at FROM favorites WHERE product_id = :product
                            UNION ALL
                            SELECT user_id, created_at FROM cart_items WHERE product_id = :product) saved
                      GROUP BY user_id) w
                    LEFT JOIN stock_notices n ON n.user_id = w.user_id AND n.product_id = :product
                """, Map.of("product", productId, "today", Timestamp.from(today)), (rs, i) -> new Watcher(
                        rs.getLong("user_id"), instant(rs, "added_at"), status(rs, "status"),
                        instant(rs, "notified_at"), rs.getBoolean("price_today")));
    }

    /** Products with a notice of an earlier day after which the stock changed again on that day. */
    public List<Long> pendingProducts(Instant today, int limit) {
        return jdbc.queryForList("""
                SELECT product_id FROM stock_notices WHERE pending AND notified_at < :today
                GROUP BY product_id ORDER BY min(notified_at), product_id LIMIT :limit
                """, Map.of("today", Timestamp.from(today), "limit", limit), Long.class);
    }

    /** The buyer still knows {@code known}; the next day's run looks at this buyer and product again. */
    public void markPending(long userId, long productId, StockStatus known, Instant now) {
        save(userId, productId, known, now, true);
    }

    /** The product's notices of earlier days were looked at. */
    public void clearPending(long productId, Instant today) {
        jdbc.update("""
                UPDATE stock_notices SET pending = FALSE
                WHERE product_id = :product AND pending AND notified_at < :today
                """, Map.of("product", productId, "today", Timestamp.from(today)));
    }

    /** Remembers what the buyer was told. */
    public void saveNotice(long userId, long productId, StockStatus status, Instant now) {
        save(userId, productId, status, now, false);
    }

    private void save(long userId, long productId, StockStatus status, Instant now, boolean pending) {
        jdbc.update("""
                INSERT INTO stock_notices (user_id, product_id, status, notified_at, pending)
                VALUES (:user, :product, :status, :now, :pending)
                ON CONFLICT (user_id, product_id)
                    DO UPDATE SET status = EXCLUDED.status, notified_at = EXCLUDED.notified_at,
                                  pending = EXCLUDED.pending
                """, Map.of("user", userId, "product", productId, "status", status.name(), "now",
                        Timestamp.from(now), "pending", pending));
    }

    private static StockStatus status(ResultSet rs, String column) throws SQLException {
        String value = rs.getString(column);
        return value == null ? null : StockStatus.valueOf(value);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }
}
