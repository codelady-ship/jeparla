package az.jeparla.interest;

import az.jeparla.common.i18n.LocalizedText;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Counts of the interest panel (#359) in one query: rows of {@code favorites}, {@code cart_items} and
 * {@code price_alerts} created since the start of the window and {@code product_contact_clicks} of its days, per
 * product, most interest first. Deleted products are left out. No user is returned.
 */
@Repository
class InterestQueries {

    /** One product with its counts; {@code total*} are the sums over every row of the filter (before paging). */
    record Row(long productId, String slug, LocalizedText name, String imageKey, long storeId, String storeName,
            String storeSlug, long favorites, long cartAdds, long contactClicks, long priceAlerts,
            Instant lastActivityAt, long totalRows, long totalFavorites, long totalCartAdds, long totalContactClicks,
            long totalPriceAlerts) {
    }

    private static final String EVENTS = """
            WITH events AS (
                SELECT f.product_id, 1 AS favorites, 0 AS cart_adds, 0 AS contact_clicks, 0 AS price_alerts,
                       f.created_at AS at
                FROM favorites f WHERE f.created_at >= :since
                UNION ALL
                SELECT c.product_id, 0, 1, 0, 0, c.created_at FROM cart_items c WHERE c.created_at >= :since
                UNION ALL
                SELECT k.product_id, 0, 0, k.clicks, 0, (k.day::timestamp AT TIME ZONE 'Asia/Baku')
                FROM product_contact_clicks k WHERE k.day >= :fromDay AND k.clicks > 0
                UNION ALL
                SELECT a.product_id, 0, 0, 0, 1, a.created_at FROM price_alerts a WHERE a.created_at >= :since
            ), per_product AS (
                SELECT product_id, sum(favorites) AS favorites, sum(cart_adds) AS cart_adds,
                       sum(contact_clicks) AS contact_clicks, sum(price_alerts) AS price_alerts, max(at) AS last_at
                FROM events GROUP BY product_id
            )
            """;

    /**
     * The public order (#456): different buyers, one each however many ways they showed interest. The store's
     * owner and accounts that are not active or have not confirmed their email (#468: one person can open many of
     * those) do not count. Contact clicks are anonymous, so one person can repeat
     * them: they only order products with the same number of buyers, by the days that had a click.
     */
    private static final String MOST_WANTED = """
            WITH interest AS (
                SELECT product_id, user_id FROM favorites WHERE created_at >= :since
                UNION
                SELECT product_id, user_id FROM cart_items WHERE created_at >= :since
                UNION
                SELECT product_id, user_id FROM price_alerts WHERE created_at >= :since
            ), wanted AS (
                SELECT i.product_id, count(*) AS buyers
                FROM interest i
                JOIN users u ON u.id = i.user_id AND u.status = 'ACTIVE' AND u.email_verified
                JOIN products p ON p.id = i.product_id AND p.deleted_at IS NULL
                JOIN stores s ON s.id = p.store_id AND s.owner_id <> i.user_id
                GROUP BY i.product_id
                HAVING count(*) >= :minBuyers
            )
            SELECT w.product_id
            FROM wanted w
            ORDER BY w.buyers DESC,
                     (SELECT count(*) FROM product_contact_clicks k
                      WHERE k.product_id = w.product_id AND k.day >= :fromDay AND k.clicks > 0) DESC,
                     w.product_id DESC
            LIMIT :limit
            """;

    private final NamedParameterJdbcTemplate jdbc;

    InterestQueries(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Products with any interest since {@code since} (contact clicks since {@code fromDay}), of one store or of all
     * when {@code storeId} is null, most interest first.
     */
    List<Row> rows(Instant since, LocalDate fromDay, Long storeId, int limit, long offset) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("since", Timestamp.from(since))
                .addValue("fromDay", fromDay)
                .addValue("limit", limit)
                .addValue("offset", offset);
        String storeFilter = "";
        if (storeId != null) {
            storeFilter = " AND p.store_id = :storeId";
            params.addValue("storeId", storeId);
        }
        String sql = EVENTS + """
                SELECT p.id, p.slug, p.name_az, p.name_en, p.name_ru,
                       s.id AS store_id, s.name AS store_name, s.slug AS store_slug,
                       (SELECT i.storage_key FROM product_images i WHERE i.product_id = p.id
                        ORDER BY i.sort_order, i.id LIMIT 1) AS image_key,
                       t.favorites, t.cart_adds, t.contact_clicks, t.price_alerts, t.last_at,
                       count(*) OVER () AS total_rows,
                       sum(t.favorites) OVER () AS total_favorites, sum(t.cart_adds) OVER () AS total_cart_adds,
                       sum(t.contact_clicks) OVER () AS total_contact_clicks,
                       sum(t.price_alerts) OVER () AS total_price_alerts
                FROM per_product t
                JOIN products p ON p.id = t.product_id
                JOIN stores s ON s.id = p.store_id
                WHERE p.deleted_at IS NULL""" + storeFilter + """

                ORDER BY t.favorites + t.cart_adds + t.contact_clicks + t.price_alerts DESC, t.last_at DESC, p.id
                LIMIT :limit OFFSET :offset
                """;
        return jdbc.query(sql, params, (rs, i) -> new Row(rs.getLong("id"), rs.getString("slug"),
                LocalizedText.of(rs.getString("name_az"), rs.getString("name_en"), rs.getString("name_ru")),
                rs.getString("image_key"), rs.getLong("store_id"), rs.getString("store_name"),
                rs.getString("store_slug"), rs.getLong("favorites"), rs.getLong("cart_adds"),
                rs.getLong("contact_clicks"), rs.getLong("price_alerts"),
                rs.getTimestamp("last_at") == null ? null : rs.getTimestamp("last_at").toInstant(),
                rs.getLong("total_rows"), rs.getLong("total_favorites"), rs.getLong("total_cart_adds"),
                rs.getLong("total_contact_clicks"), rs.getLong("total_price_alerts")));
    }

    /** Products that at least {@code minBuyers} different buyers want, most buyers first. */
    List<Long> mostWanted(Instant since, LocalDate fromDay, int minBuyers, int limit) {
        return jdbc.queryForList(MOST_WANTED, new MapSqlParameterSource()
                .addValue("since", Timestamp.from(since))
                .addValue("fromDay", fromDay)
                .addValue("minBuyers", minBuyers)
                .addValue("limit", limit), Long.class);
    }

    /** How many products {@link #rows} has in all (for a page after the last one). */
    long count(Instant since, LocalDate fromDay, Long storeId) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("since", Timestamp.from(since))
                .addValue("fromDay", fromDay);
        String storeFilter = "";
        if (storeId != null) {
            storeFilter = " AND p.store_id = :storeId";
            params.addValue("storeId", storeId);
        }
        Long count = jdbc.queryForObject(EVENTS + """
                SELECT count(*) FROM per_product t JOIN products p ON p.id = t.product_id
                WHERE p.deleted_at IS NULL""" + storeFilter, params, Long.class);
        return count == null ? 0 : count;
    }
}
