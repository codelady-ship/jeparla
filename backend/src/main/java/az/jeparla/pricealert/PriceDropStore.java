package az.jeparla.pricealert;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * The SQL of the price-drop job (#359): the watermark over {@code price_history}, who watches a product (favorites
 * and cart), the last notice per buyer and product, and the price targets that wait. Call inside a transaction.
 */
@Repository
public class PriceDropStore {

    /** Watermark name of the price-drop job in {@code job_watermarks}. */
    static final String WATERMARK = "price-drops";

    /** One {@code price_history} row with its product. */
    public record HistoryRow(long id, long productId, long variantId, BigDecimal price, BigDecimal previousPrice,
            String currency, Instant createdAt) {

        /** A change to a lower price (not the first price of a variant). */
        boolean isDrop() {
            return previousPrice != null && price.compareTo(previousPrice) < 0;
        }
    }

    /** What a buyer saw last: the price saved with the favorite or cart row (newest of the two), may be null. */
    public record Watcher(long userId, BigDecimal savedPrice, String savedCurrency) {
    }

    /** The last price-drop notice of a buyer on a product. */
    public record Notice(BigDecimal price, String currency, Instant notifiedAt) {
    }

    /** A price target that waits. */
    public record PendingAlert(long id, long userId, long productId, BigDecimal targetAmount, String targetCurrency) {
    }

    private final JdbcTemplate jdbc;

    public PriceDropStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** The id of the last {@code price_history} row the job handled, locked until the transaction ends. */
    public long lockWatermark() {
        List<Long> found = jdbc.queryForList("SELECT last_id FROM job_watermarks WHERE name = ? FOR UPDATE",
                Long.class, WATERMARK);
        if (!found.isEmpty()) {
            return found.getFirst();
        }
        // Not there (e.g. removed by hand): start after the newest row, never with old changes.
        jdbc.update("""
                INSERT INTO job_watermarks (name, last_id)
                SELECT ?, coalesce(max(id), 0) FROM price_history
                ON CONFLICT (name) DO NOTHING
                """, WATERMARK);
        return jdbc.queryForObject("SELECT last_id FROM job_watermarks WHERE name = ? FOR UPDATE", Long.class,
                WATERMARK);
    }

    public void moveWatermark(long lastId, Instant now) {
        jdbc.update("UPDATE job_watermarks SET last_id = ?, updated_at = ? WHERE name = ? AND last_id < ?", lastId,
                Timestamp.from(now), WATERMARK, lastId);
    }

    /** Up to {@code limit} history rows after {@code afterId}, oldest first. */
    public List<HistoryRow> historyAfter(long afterId, int limit) {
        return jdbc.query("""
                SELECT h.id, v.product_id, h.variant_id, h.price, h.previous_price, h.currency, h.created_at
                FROM price_history h JOIN product_variants v ON v.id = h.variant_id
                WHERE h.id > ? ORDER BY h.id LIMIT ?
                """, (rs, i) -> new HistoryRow(rs.getLong("id"), rs.getLong("product_id"), rs.getLong("variant_id"),
                        rs.getBigDecimal("price"), rs.getBigDecimal("previous_price"), rs.getString("currency").trim(),
                        rs.getTimestamp("created_at").toInstant()),
                afterId, limit);
    }

    /**
     * Buyers who saved the product or put it in the cart, one per buyer: when both, the row added last tells what
     * the buyer saw last.
     */
    public List<Watcher> watchers(long productId) {
        return jdbc.query("""
                SELECT DISTINCT ON (user_id) user_id, saved_price, saved_currency FROM (
                    SELECT user_id, saved_price, saved_currency, created_at FROM favorites WHERE product_id = ?
                    UNION ALL
                    SELECT user_id, saved_price, saved_currency, created_at FROM cart_items WHERE product_id = ?
                ) w ORDER BY user_id, created_at DESC
                """, (rs, i) -> new Watcher(rs.getLong("user_id"), rs.getBigDecimal("saved_price"),
                        rs.getString("saved_currency") == null ? null : rs.getString("saved_currency").trim()),
                productId, productId);
    }

    /** The last price-drop notice per buyer on the product. */
    public Map<Long, Notice> notices(long productId) {
        Map<Long, Notice> notices = new HashMap<>();
        jdbc.query("SELECT user_id, price, currency, notified_at FROM price_drop_notices WHERE product_id = ?",
                rs -> {
                    notices.put(rs.getLong("user_id"), new Notice(rs.getBigDecimal("price"),
                            rs.getString("currency").trim(), rs.getTimestamp("notified_at").toInstant()));
                }, productId);
        return notices;
    }

    /** Buyers told since {@code since} that their target on the product was reached (no second notice then). */
    public Set<Long> targetReachedSince(long productId, Instant since) {
        return new HashSet<>(jdbc.queryForList(
                "SELECT user_id FROM price_alerts WHERE product_id = ? AND notified_at >= ?", Long.class, productId,
                Timestamp.from(since)));
    }

    /** Buyers with a stock notice on the product since {@code since} (#360): one notice a day, price and stock together. */
    public Set<Long> stockNoticeSince(long productId, Instant since) {
        return new HashSet<>(jdbc.queryForList(
                "SELECT user_id FROM stock_notices WHERE product_id = ? AND notified_at >= ?", Long.class, productId,
                Timestamp.from(since)));
    }

    /** A price drop that waits for the next day. */
    public record WaitingDrop(long userId, long productId, BigDecimal seenPrice, String currency) {
    }

    /** The buyer hears about the drop from {@code seen} on another day, if it still holds then (#428). The first drop counts. */
    public void saveWaitingDrop(long userId, long productId, BigDecimal seen, String currency, Instant now) {
        jdbc.update("""
                INSERT INTO price_drop_waiting (user_id, product_id, seen_price, currency, since)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (user_id, product_id) DO NOTHING
                """, userId, productId, seen, currency, Timestamp.from(now));
    }

    /** Takes up to {@code limit} drops that wait since before {@code before} out of the table. */
    public List<WaitingDrop> takeWaitingDrops(Instant before, int limit) {
        return jdbc.query("""
                DELETE FROM price_drop_waiting w
                USING (SELECT user_id, product_id FROM price_drop_waiting WHERE since < ?
                       ORDER BY since, product_id, user_id LIMIT ?) due
                WHERE w.user_id = due.user_id AND w.product_id = due.product_id
                RETURNING w.user_id, w.product_id, w.seen_price, w.currency
                """, (rs, i) -> new WaitingDrop(rs.getLong("user_id"), rs.getLong("product_id"),
                        rs.getBigDecimal("seen_price"), rs.getString("currency").trim()),
                Timestamp.from(before), limit);
    }

    /** Remembers the price the buyer was told about. */
    public void saveNotice(long userId, long productId, BigDecimal price, String currency, Instant now) {
        jdbc.update("""
                INSERT INTO price_drop_notices (user_id, product_id, price, currency, notified_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (user_id, product_id)
                    DO UPDATE SET price = EXCLUDED.price, currency = EXCLUDED.currency,
                                  notified_at = EXCLUDED.notified_at
                """, userId, productId, price, currency, Timestamp.from(now));
    }

    /**
     * The honest "old price" of a discount (#360): when a running campaign lowers this variant now, the lowest price
     * any variant of the product had since {@code since} before its current one, in the variant's currency. Every
     * earlier price is the {@code previous_price} of the change that replaced it. Empty without a discount.
     */
    public Optional<BigDecimal> lowestBeforeDiscount(long variantId, Instant since) {
        return Optional.ofNullable(jdbc.queryForObject("""
                SELECT min(h.previous_price)
                FROM product_variants v
                    JOIN product_variants other ON other.product_id = v.product_id
                    JOIN price_history h ON h.variant_id = other.id
                WHERE v.id = ? AND v.campaign_id IS NOT NULL AND v.base_price > v.price
                  AND h.created_at >= ? AND h.currency = v.currency
                """, BigDecimal.class, variantId, Timestamp.from(since)));
    }

    /** Up to {@code limit} targets that wait, after id {@code afterId}, by id. */
    public List<PendingAlert> pendingAlerts(long afterId, int limit) {
        return jdbc.query("""
                SELECT id, user_id, product_id, target_amount, target_currency FROM price_alerts
                WHERE notified_at IS NULL AND id > ? ORDER BY id LIMIT ?
                """, (rs, i) -> new PendingAlert(rs.getLong("id"), rs.getLong("user_id"), rs.getLong("product_id"),
                        rs.getBigDecimal("target_amount"), rs.getString("target_currency").trim()),
                afterId, limit);
    }

    /**
     * Marks a target notified unless the buyer changed it meanwhile (then it waits with the new target). Returns
     * whether it was marked.
     */
    public boolean markNotified(PendingAlert alert, Instant now) {
        return jdbc.update("""
                UPDATE price_alerts SET notified_at = ?
                WHERE id = ? AND notified_at IS NULL AND target_amount = ? AND target_currency = ?
                """, Timestamp.from(now), alert.id(), alert.targetAmount(), alert.targetCurrency()) == 1;
    }
}
