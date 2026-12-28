package az.jeparla.promo;

import az.jeparla.promo.dto.AdminPromoUseDto;
import az.jeparla.promo.dto.InfluencerDto;
import az.jeparla.promo.dto.MerchantPromoUseDto;
import az.jeparla.promo.dto.PromoReportRowDto;
import az.jeparla.promo.dto.PromoSourceDto;
import az.jeparla.promo.dto.PromoStoreDto;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** The SQL of promo codes. The services own the transactions and the rules. */
@Component
class PromoStore {

    record Code(long id, String code, long userId) {
    }

    record Use(long id, long storeId, String storeName, String storeSlug, int percent, Instant storeConfirmedAt,
            Instant customerConfirmedAt) {
    }

    record Settings(int percent, boolean enabled) {
    }

    private static final String CODE = "SELECT id, code, user_id FROM promo_codes WHERE ";
    private static final String INFLUENCER = """
            SELECT i.id, i.name, i.code, i.active, count(u.id) FILTER (
                       WHERE u.store_confirmed_at IS NOT NULL AND u.customer_confirmed_at IS NOT NULL) AS confirmed
            FROM promo_influencers i LEFT JOIN promo_uses u ON u.influencer_id = i.id
            """;

    private final JdbcTemplate jdbc;

    PromoStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Code> codeOf(long userId) {
        return jdbc.query(CODE + "user_id = ?", PromoStore::code, userId).stream().findFirst();
    }

    /** Locks the code until the transaction ends: the store and the customer may confirm at the same moment. */
    Optional<Code> lockCodeOf(long userId) {
        return jdbc.query(CODE + "user_id = ? FOR UPDATE", PromoStore::code, userId).stream().findFirst();
    }

    Optional<Code> lockCode(String code) {
        return jdbc.query(CODE + "code = ? FOR UPDATE", PromoStore::code, code).stream().findFirst();
    }

    /** False when the code, the account or the phone already has a row. */
    boolean insertCode(String code, long userId, String name, String phone) {
        return jdbc.update("""
                INSERT INTO promo_codes (code, user_id, customer_name, customer_phone) VALUES (?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """, code, userId, name, phone) == 1;
    }

    boolean phoneTaken(String phone) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM promo_codes WHERE customer_phone = ?)", Boolean.class, phone));
    }

    Optional<Use> useOf(long codeId) {
        return jdbc.query("""
                SELECT u.id, u.store_id, s.name, s.slug, u.percent, u.store_confirmed_at, u.customer_confirmed_at
                FROM promo_uses u JOIN stores s ON s.id = u.store_id WHERE u.code_id = ?
                """, (rs, n) -> new Use(rs.getLong("id"), rs.getLong("store_id"), rs.getString("name"),
                rs.getString("slug"), rs.getInt("percent"), instant(rs, "store_confirmed_at"),
                instant(rs, "customer_confirmed_at")), codeId).stream().findFirst();
    }

    void insertUse(Code code, long storeId, int percent, Long influencerId, Instant storeAt, Instant customerAt) {
        jdbc.update("""
                INSERT INTO promo_uses (code, code_id, store_id, influencer_id, percent, store_confirmed_at,
                                        customer_confirmed_at) VALUES (?, ?, ?, ?, ?, ?, ?)
                """, code.code(), code.id(), storeId, influencerId, percent, timestamp(storeAt), timestamp(customerAt));
    }

    void confirmByStore(long useId, Long influencerId, Instant at) {
        jdbc.update("UPDATE promo_uses SET store_confirmed_at = ?, influencer_id = ? WHERE id = ?", timestamp(at),
                influencerId, useId);
    }

    void confirmByCustomer(long useId, Instant at) {
        jdbc.update("UPDATE promo_uses SET customer_confirmed_at = ? WHERE id = ?", timestamp(at), useId);
    }

    Optional<Settings> settings(long storeId) {
        return jdbc.query("SELECT percent, enabled FROM promo_stores WHERE store_id = ?",
                (rs, n) -> new Settings(rs.getInt("percent"), rs.getBoolean("enabled")), storeId).stream().findFirst();
    }

    void saveSettings(long storeId, int percent, boolean enabled) {
        jdbc.update("""
                INSERT INTO promo_stores (store_id, percent, enabled) VALUES (?, ?, ?)
                ON CONFLICT (store_id) DO UPDATE
                SET percent = excluded.percent, enabled = excluded.enabled, updated_at = now()
                """, storeId, percent, enabled);
    }

    /** Approved stores that take codes now, by name. */
    List<PromoStoreDto> openStores() {
        return jdbc.query("""
                SELECT s.id, s.name, s.slug, p.percent FROM promo_stores p JOIN stores s ON s.id = p.store_id
                WHERE p.enabled AND s.status = 'APPROVED' ORDER BY s.name, s.id
                """, (rs, n) -> new PromoStoreDto(rs.getLong("id"), rs.getString("name"), rs.getString("slug"),
                rs.getInt("percent")));
    }

    /** Codes the store entered. One only the customer confirmed is left out: the store must not learn the code. */
    List<MerchantPromoUseDto> usesOfStore(long storeId, int limit) {
        return jdbc.query("""
                SELECT u.id, u.code, u.percent, i.code AS influencer_code, u.store_confirmed_at, u.customer_confirmed_at
                FROM promo_uses u LEFT JOIN promo_influencers i ON i.id = u.influencer_id
                WHERE u.store_id = ? AND u.store_confirmed_at IS NOT NULL
                ORDER BY u.store_confirmed_at DESC, u.id DESC LIMIT ?
                """, (rs, n) -> new MerchantPromoUseDto(rs.getLong("id"), rs.getString("code"), rs.getInt("percent"),
                rs.getString("influencer_code"), instant(rs, "store_confirmed_at"),
                instant(rs, "customer_confirmed_at")), storeId, limit);
    }

    long countUses() {
        return jdbc.queryForObject("SELECT count(*) FROM promo_uses", Long.class);
    }

    List<AdminPromoUseDto> uses(int limit, long offset) {
        return jdbc.query("""
                SELECT u.id, u.code, c.customer_name, c.customer_phone, u.store_id, s.name AS store_name, u.percent,
                       i.name AS influencer_name, i.code AS influencer_code, u.store_confirmed_at,
                       u.customer_confirmed_at, u.created_at
                FROM promo_uses u JOIN stores s ON s.id = u.store_id
                LEFT JOIN promo_codes c ON c.id = u.code_id LEFT JOIN promo_influencers i ON i.id = u.influencer_id
                ORDER BY u.id DESC LIMIT ? OFFSET ?
                """, (rs, n) -> new AdminPromoUseDto(rs.getLong("id"), rs.getString("code"),
                rs.getString("customer_name"), rs.getString("customer_phone"), rs.getLong("store_id"),
                rs.getString("store_name"), rs.getInt("percent"), rs.getString("influencer_name"),
                rs.getString("influencer_code"), instant(rs, "store_confirmed_at"),
                instant(rs, "customer_confirmed_at"), instant(rs, "created_at")), limit, offset);
    }

    /**
     * Every store that takes codes, had one used or was contacted from {@code from} to {@code to} (both included). A sale
     * belongs to the day it reached its present state: a confirmed one to its second confirmation (#442).
     */
    List<PromoReportRowDto> report(LocalDate from, LocalDate to, Instant since) {
        Map<Long, List<PromoSourceDto>> sources = new HashMap<>();
        jdbc.query("""
                SELECT store_id, source, sum(visits) AS visits FROM store_referral_counts
                WHERE day BETWEEN ? AND ? GROUP BY store_id, source HAVING sum(visits) > 0
                ORDER BY visits DESC, source
                """, rs -> {
            sources.computeIfAbsent(rs.getLong("store_id"), id -> new ArrayList<>())
                    .add(new PromoSourceDto(rs.getString("source"), rs.getLong("visits")));
        }, from, to);
        return jdbc.query("""
                WITH contacts AS (
                    SELECT p.store_id, sum(c.clicks) AS clicks
                    FROM product_contact_clicks c JOIN products p ON p.id = c.product_id
                    WHERE c.day BETWEEN ? AND ? GROUP BY p.store_id)
                SELECT s.id, s.name, COALESCE(max(k.clicks), 0) AS contacts,
                       count(u.id) FILTER (WHERE u.store_confirmed_at IS NOT NULL
                           AND u.customer_confirmed_at IS NOT NULL) AS confirmed,
                       count(u.id) FILTER (WHERE u.customer_confirmed_at IS NULL) AS store_only,
                       count(u.id) FILTER (WHERE u.store_confirmed_at IS NULL) AS customer_only,
                       count(u.id) FILTER (WHERE u.store_confirmed_at IS NOT NULL
                           AND u.customer_confirmed_at IS NOT NULL AND u.influencer_id IS NOT NULL) AS via_influencer
                FROM stores s LEFT JOIN contacts k ON k.store_id = s.id
                LEFT JOIN promo_uses u ON u.store_id = s.id
                    AND GREATEST(u.store_confirmed_at, u.customer_confirmed_at) >= ?
                WHERE u.id IS NOT NULL OR k.clicks > 0
                   OR EXISTS (SELECT 1 FROM promo_stores p WHERE p.store_id = s.id AND p.enabled)
                   OR EXISTS (SELECT 1 FROM store_referral_counts r
                              WHERE r.store_id = s.id AND r.visits > 0 AND r.day BETWEEN ? AND ?)
                GROUP BY s.id, s.name ORDER BY confirmed DESC, contacts DESC, s.name, s.id
                """, (rs, n) -> new PromoReportRowDto(rs.getLong("id"), rs.getString("name"), rs.getLong("confirmed"),
                rs.getLong("store_only"), rs.getLong("customer_only"), rs.getLong("via_influencer"),
                rs.getLong("contacts"), sources.getOrDefault(rs.getLong("id"), List.of())),
                from, to, timestamp(since), from, to);
    }

    Optional<Long> activeInfluencer(String code) {
        return jdbc.queryForList("SELECT id FROM promo_influencers WHERE code = ? AND active", Long.class, code)
                .stream().findFirst();
    }

    boolean insertInfluencer(String code, String name) {
        return jdbc.update("INSERT INTO promo_influencers (code, name) VALUES (?, ?) ON CONFLICT DO NOTHING", code,
                name) == 1;
    }

    boolean setInfluencerActive(long id, boolean active) {
        return jdbc.update("UPDATE promo_influencers SET active = ? WHERE id = ?", active, id) == 1;
    }

    List<InfluencerDto> influencers() {
        return jdbc.query(INFLUENCER + " GROUP BY i.id ORDER BY i.id DESC", PromoStore::influencerRow);
    }

    Optional<InfluencerDto> influencer(String code) {
        return jdbc.query(INFLUENCER + " WHERE i.code = ? GROUP BY i.id", PromoStore::influencerRow, code).stream()
                .findFirst();
    }

    Optional<InfluencerDto> influencer(long id) {
        return jdbc.query(INFLUENCER + " WHERE i.id = ? GROUP BY i.id", PromoStore::influencerRow, id).stream()
                .findFirst();
    }

    private static Code code(ResultSet rs, int row) throws SQLException {
        return new Code(rs.getLong("id"), rs.getString("code"), rs.getLong("user_id"));
    }

    private static InfluencerDto influencerRow(ResultSet rs, int row) throws SQLException {
        return new InfluencerDto(rs.getLong("id"), rs.getString("name"), rs.getString("code"), rs.getBoolean("active"),
                rs.getLong("confirmed"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    private static Timestamp timestamp(Instant value) {
        return value == null ? null : Timestamp.from(value);
    }
}
