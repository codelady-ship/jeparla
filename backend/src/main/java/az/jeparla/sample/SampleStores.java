package az.jeparla.sample;

import az.jeparla.common.storage.ImageProbe.ImageInfo;
import az.jeparla.common.storage.VideoProbe.VideoInfo;
import az.jeparla.product.FashionMaterial;
import az.jeparla.product.Metal;
import az.jeparla.sample.SampleRows.ImageRow;
import az.jeparla.sample.SampleRows.ProductData;
import az.jeparla.sample.SampleRows.ProductRow;
import az.jeparla.sample.SampleRows.StoreData;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.SampleRows.VideoRow;
import az.jeparla.sample.dto.AdminSampleStoreDto;
import az.jeparla.store.SellerKind;
import az.jeparla.store.StoreStatus;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.dao.support.DataAccessUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * The SQL of the sample store pages (V102). A page is public while it is OPEN and nobody has taken it over, or the
 * store that did is still waiting for its approval; then the store's own page answers at the same address. With
 * nothing to show (every product hidden, V106) there is no page either.
 */
@Repository
public class SampleStores {

    private static final String SELECT_STORE = """
            SELECT m.id, m.slug, m.name, m.instagram, m.whatsapp, m.city, m.address, m.seller_kind, m.description_az,
                   m.description_en, m.description_ru, m.status, m.link_expires_at, m.store_id, m.claimed_at
            FROM sample_stores m LEFT JOIN stores s ON s.id = m.store_id
            """;

    private static final String PUBLIC = """
             WHERE m.status = 'OPEN' AND (m.claimed_at IS NULL OR s.status = 'PENDING')
               AND EXISTS (SELECT 1 FROM sample_products p JOIN sample_images i ON i.sample_product_id = p.id
                           WHERE p.sample_store_id = m.id AND p.hidden_by IS NULL)""";

    private final JdbcTemplate jdbc;

    public SampleStores(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ stores

    public List<StoreRow> all() {
        return jdbc.query(SELECT_STORE + " ORDER BY m.id", SampleStores::store);
    }

    public List<StoreRow> publicPages() {
        return jdbc.query(SELECT_STORE + PUBLIC + " ORDER BY m.id", SampleStores::store);
    }

    public Optional<StoreRow> publicPage(String slug) {
        return one(jdbc.query(SELECT_STORE + PUBLIC + " AND m.slug = ?", SampleStores::store, slug));
    }

    /** Locked until the transaction ends. */
    public Optional<StoreRow> lock(long id) {
        return one(jdbc.query(SELECT_STORE + " WHERE m.id = ? FOR UPDATE OF m", SampleStores::store, id));
    }

    public Optional<StoreRow> lock(String slug) {
        return one(jdbc.query(SELECT_STORE + " WHERE m.slug = ? FOR UPDATE OF m", SampleStores::store, slug));
    }

    public Optional<StoreRow> bySlug(String slug) {
        return one(jdbc.query(SELECT_STORE + " WHERE m.slug = ?", SampleStores::store, slug));
    }

    public boolean slugTaken(String slug) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM sample_stores WHERE slug = ?)",
                Boolean.class, slug));
    }

    public long insert(StoreData d) {
        return jdbc.queryForObject("""
                INSERT INTO sample_stores (slug, name, instagram, whatsapp, city, address, seller_kind,
                                           description_az, description_en, description_ru)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, d.slug(), d.name(), d.instagram(), d.whatsapp(), d.city(), d.address(),
                d.kind().name(), d.descriptionAz(), d.descriptionEn(), d.descriptionRu());
    }

    public void update(long id, StoreData d) {
        jdbc.update("""
                UPDATE sample_stores SET name = ?, instagram = ?, whatsapp = ?, city = ?, address = ?, seller_kind = ?,
                       description_az = ?, description_en = ?, description_ru = ?
                WHERE id = ?
                """, d.name(), d.instagram(), d.whatsapp(), d.city(), d.address(), d.kind().name(),
                d.descriptionAz(), d.descriptionEn(), d.descriptionRu(), id);
    }

    public void setStatus(long id, SampleStatus status) {
        jdbc.update("UPDATE sample_stores SET status = ? WHERE id = ?", status.name(), id);
    }

    public void delete(long id) {
        jdbc.update("DELETE FROM sample_stores WHERE id = ?", id);
    }

    // ------------------------------------------------------------------ take-over link

    /** Replaces the link before it; both null revoke it. */
    public void setLink(long id, String hash, Instant expiresAt) {
        jdbc.update("UPDATE sample_stores SET link_hash = ?, link_expires_at = ? WHERE id = ?", hash,
                timestamp(expiresAt), id);
    }

    /** The open links of the page {@code storeId} took over. */
    public void revokeLinks(long storeId) {
        jdbc.update("UPDATE sample_stores SET link_hash = NULL, link_expires_at = NULL WHERE store_id = ?", storeId);
    }

    public Optional<StoreRow> byLink(String hash, Instant now) {
        return one(jdbc.query(SELECT_STORE + " WHERE m.link_hash = ? AND m.link_expires_at > ?", SampleStores::store,
                hash, timestamp(now)));
    }

    /** The same, locked: of two uses at once the second finds the link gone. */
    public Optional<StoreRow> lockByLink(String hash, Instant now) {
        return one(jdbc.query(SELECT_STORE + " WHERE m.link_hash = ? AND m.link_expires_at > ? FOR UPDATE OF m",
                SampleStores::store, hash, timestamp(now)));
    }

    /** The link is used up and the page belongs to {@code storeId}. */
    public void claim(long id, long storeId, Instant now) {
        jdbc.update("""
                UPDATE sample_stores SET store_id = ?, claimed_at = ?, link_hash = NULL, link_expires_at = NULL
                WHERE id = ?
                """, storeId, timestamp(now), id);
    }

    public void markHandedOver(long imageId) {
        jdbc.update("UPDATE sample_images SET handed_over = TRUE WHERE id = ?", imageId);
    }

    /**
     * Photo drafts an earlier, refused store got from this page and still has go to {@code storeId}.
     *
     * @return how many moved
     */
    public int moveDrafts(long id, long fromStoreId, long storeId) {
        return jdbc.update("""
                UPDATE product_drafts d SET store_id = ?
                FROM sample_images i JOIN sample_products p ON p.id = i.sample_product_id
                WHERE p.sample_store_id = ? AND i.handed_over AND d.image_key = i.storage_key AND d.store_id = ?
                """, storeId, id, fromStoreId);
    }

    /** How many products a link brings its store: every one that is new to it, and the drafts it gets from before. */
    public int handedByLink(StoreRow page) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM sample_products p
                WHERE p.sample_store_id = ?
                  AND (NOT EXISTS (SELECT 1 FROM sample_images i
                                   WHERE i.sample_product_id = p.id AND i.handed_over)
                       OR EXISTS (SELECT 1 FROM sample_images i JOIN product_drafts d ON d.image_key = i.storage_key
                                  WHERE i.sample_product_id = p.id AND i.handed_over AND d.store_id = ?))
                """, Integer.class, page.id(), page.storeId());
    }

    /** The stores that took pages over, by sample id. */
    public Optional<AdminSampleStoreDto.Claim> claimOf(StoreRow sample) {
        if (sample.claimedAt() == null) {
            return Optional.empty();
        }
        String expected = sample.data().whatsapp();
        List<AdminSampleStoreDto.Claim> found = jdbc.query("""
                SELECT s.id, s.name, s.status, s.whatsapp, u.phone
                FROM stores s JOIN users u ON u.id = s.owner_id WHERE s.id = ?
                """, (rs, i) -> {
                    String phone = rs.getString("phone");
                    String whatsapp = rs.getString("whatsapp");
                    return new AdminSampleStoreDto.Claim(rs.getLong("id"), rs.getString("name"),
                            StoreStatus.valueOf(rs.getString("status")), phone, whatsapp,
                            // Every number: whoever has the link is told the page's one and can type it as one of them.
                            expected == null ? null
                                    : expected.equals(whatsapp) && (phone == null || expected.equals(phone)),
                            sample.claimedAt());
                }, sample.storeId());
        // The store is gone (its account was deleted): the page stays taken over.
        return Optional.of(found.isEmpty()
                ? new AdminSampleStoreDto.Claim(null, null, null, null, null, null, sample.claimedAt())
                : found.getFirst());
    }

    // ------------------------------------------------------------------ products and photos

    public List<ProductRow> products(long sampleStoreId) {
        return jdbc.query("""
                SELECT p.*, c.slug AS category_slug FROM sample_products p LEFT JOIN categories c ON c.id = p.category_id
                WHERE p.sample_store_id = ? ORDER BY p.ref, p.id
                """, SampleStores::product, sampleStoreId);
    }

    public Optional<ProductRow> product(long productId) {
        return one(jdbc.query("""
                SELECT p.*, c.slug AS category_slug FROM sample_products p LEFT JOIN categories c ON c.id = p.category_id
                WHERE p.id = ?
                """, SampleStores::product, productId));
    }

    public long insertProduct(long sampleStoreId, ProductData d) {
        return jdbc.queryForObject("""
                INSERT INTO sample_products (sample_store_id, ref, name_az, name_en, name_ru, description_az,
                    description_en, description_ru, category_id, metal, material, fineness, weight_grams, size, price,
                    post_url, post_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, sampleStoreId, d.ref(), d.nameAz(), d.nameEn(), d.nameRu(), d.descriptionAz(),
                d.descriptionEn(), d.descriptionRu(), d.categoryId(), name(d.metal()), name(d.material()),
                d.fineness(), d.weightGrams(), d.size(), d.price(), d.postUrl(), d.postDate());
    }

    public void updateProduct(long id, ProductData d) {
        jdbc.update("""
                UPDATE sample_products SET name_az = ?, name_en = ?, name_ru = ?, description_az = ?,
                    description_en = ?, description_ru = ?, category_id = ?, metal = ?, material = ?, fineness = ?,
                    weight_grams = ?, size = ?, price = ?, post_url = ?, post_date = ?
                WHERE id = ?
                """, d.nameAz(), d.nameEn(), d.nameRu(), d.descriptionAz(), d.descriptionEn(), d.descriptionRu(),
                d.categoryId(), name(d.metal()), name(d.material()), d.fineness(), d.weightGrams(), d.size(),
                d.price(), d.postUrl(), d.postDate(), id);
    }

    /** {@code null} shows the product again. */
    public void hideProduct(long id, SampleHidden by) {
        jdbc.update("UPDATE sample_products SET hidden_by = ? WHERE id = ?", name(by), id);
    }

    /** Photos of every product of the page: the studio photo first, then the store's own. */
    public List<ImageRow> images(long sampleStoreId) {
        return jdbc.query("""
                SELECT i.* FROM sample_images i JOIN sample_products p ON p.id = i.sample_product_id
                WHERE p.sample_store_id = ? ORDER BY i.sample_product_id, i.ai_generated DESC, i.position, i.id
                """, SampleStores::image, sampleStoreId);
    }

    /** False when the product has this photo already. */
    public boolean insertImage(long productId, int position, String sha256, String key, ImageInfo info,
            boolean aiGenerated) {
        return jdbc.update("""
                INSERT INTO sample_images (sample_product_id, position, sha256, storage_key, content_type, width, height,
                    ai_generated)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (sample_product_id, sha256) DO NOTHING
                """, productId, position, sha256, key, info.contentType(), info.width(), info.height(),
                aiGenerated) == 1;
    }

    public void moveImage(long id, int position) {
        jdbc.update("UPDATE sample_images SET position = ? WHERE id = ?", position, id);
    }

    public void deleteImage(long id) {
        jdbc.update("DELETE FROM sample_images WHERE id = ?", id);
    }

    public List<VideoRow> videos(long sampleStoreId) {
        return jdbc.query("""
                SELECT v.* FROM sample_videos v JOIN sample_products p ON p.id = v.sample_product_id
                WHERE p.sample_store_id = ? ORDER BY v.id
                """, SampleStores::video, sampleStoreId);
    }

    /** False when the product has a video already. */
    public boolean insertVideo(long productId, String sha256, String key, VideoInfo info, boolean aiGenerated) {
        return jdbc.update("""
                INSERT INTO sample_videos (sample_product_id, sha256, storage_key, content_type, duration_ms, width,
                    height, ai_generated)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (sample_product_id) DO NOTHING
                """, productId, sha256, key, info.contentType(), (int) info.durationMs(), info.width(), info.height(),
                aiGenerated) == 1;
    }

    public void deleteVideo(long id) {
        jdbc.update("DELETE FROM sample_videos WHERE id = ?", id);
    }

    // ------------------------------------------------------------------ requests

    public void insertRequest(long sampleStoreId, SampleRequestKind kind, String phone, String note, Instant now) {
        jdbc.update("""
                INSERT INTO sample_requests (sample_store_id, kind, phone, note, created_at) VALUES (?, ?, ?, ?, ?)
                """, sampleStoreId, kind.name(), phone, note, timestamp(now));
    }

    public List<AdminSampleStoreDto.Request> requests(long sampleStoreId) {
        return jdbc.query("SELECT * FROM sample_requests WHERE sample_store_id = ? ORDER BY created_at, id",
                (rs, i) -> new AdminSampleStoreDto.Request(rs.getLong("id"),
                        SampleRequestKind.valueOf(rs.getString("kind")), rs.getString("phone"), rs.getString("note"),
                        rs.getTimestamp("created_at").toInstant()),
                sampleStoreId);
    }

    public int countRequests(long sampleStoreId, SampleRequestKind kind) {
        return jdbc.queryForObject("SELECT count(*) FROM sample_requests WHERE sample_store_id = ? AND kind = ?",
                Integer.class, sampleStoreId, kind.name());
    }

    /** Whether the same number asked for the same already and waits. */
    public boolean hasRequest(long sampleStoreId, SampleRequestKind kind, String phone) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM sample_requests WHERE sample_store_id = ? AND kind = ? AND phone = ?)
                """, Boolean.class, sampleStoreId, kind.name(), phone));
    }

    public boolean deleteRequest(long sampleStoreId, long requestId) {
        return jdbc.update("DELETE FROM sample_requests WHERE id = ? AND sample_store_id = ?", requestId,
                sampleStoreId) == 1;
    }

    // ------------------------------------------------------------------ mapping

    private static <T> Optional<T> one(List<T> rows) {
        return Optional.ofNullable(DataAccessUtils.singleResult(rows));
    }

    private static StoreRow store(ResultSet rs, int row) throws SQLException {
        return new StoreRow(rs.getLong("id"),
                new StoreData(rs.getString("slug"), rs.getString("name"), rs.getString("instagram"),
                        rs.getString("whatsapp"), rs.getString("city"), rs.getString("address"),
                        SellerKind.valueOf(rs.getString("seller_kind")), rs.getString("description_az"),
                        rs.getString("description_en"), rs.getString("description_ru")),
                SampleStatus.valueOf(rs.getString("status")), instant(rs, "link_expires_at"),
                rs.getObject("store_id", Long.class), instant(rs, "claimed_at"));
    }

    private static ProductRow product(ResultSet rs, int row) throws SQLException {
        String metal = rs.getString("metal");
        String material = rs.getString("material");
        String hidden = rs.getString("hidden_by");
        return new ProductRow(rs.getLong("id"), rs.getLong("sample_store_id"), rs.getString("category_slug"),
                new ProductData(rs.getString("ref"), rs.getString("name_az"), rs.getString("name_en"),
                        rs.getString("name_ru"), rs.getString("description_az"), rs.getString("description_en"),
                        rs.getString("description_ru"), rs.getObject("category_id", Long.class),
                        metal == null ? null : Metal.valueOf(metal),
                        material == null ? null : FashionMaterial.valueOf(material),
                        rs.getObject("fineness", Integer.class), rs.getBigDecimal("weight_grams"),
                        rs.getString("size"), rs.getBigDecimal("price"), rs.getString("post_url"),
                        rs.getObject("post_date", LocalDate.class)),
                hidden == null ? null : SampleHidden.valueOf(hidden));
    }

    private static ImageRow image(ResultSet rs, int row) throws SQLException {
        return new ImageRow(rs.getLong("id"), rs.getLong("sample_product_id"), rs.getInt("position"),
                rs.getString("sha256"), rs.getString("storage_key"), rs.getString("content_type"), rs.getInt("width"),
                rs.getInt("height"), rs.getBoolean("ai_generated"), rs.getBoolean("handed_over"));
    }

    private static VideoRow video(ResultSet rs, int row) throws SQLException {
        return new VideoRow(rs.getLong("id"), rs.getLong("sample_product_id"), rs.getString("sha256"),
                rs.getString("storage_key"), rs.getString("content_type"), rs.getInt("duration_ms"),
                rs.getInt("width"), rs.getInt("height"), rs.getBoolean("ai_generated"));
    }

    private static String name(Enum<?> value) {
        return value == null ? null : value.name();
    }

    private static Timestamp timestamp(Instant instant) {
        return instant == null ? null : Timestamp.from(instant);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }
}
