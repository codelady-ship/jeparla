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
import java.util.Set;
import org.springframework.dao.support.DataAccessUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * The SQL of the sample store pages (V102). A page is public while it is OPEN and nobody has taken it over, or the
 * store that did was never approved: it waits, or an admin refused it. From its first approval on the store's own page
 * answers at the same address, and the products it has not finished yet are shown there ({@link #waitingProducts}).
 * With nothing to show (every product hidden, V106) there is no page either.
 */
@Repository
public class SampleStores {

    private static final String SELECT_STORE = """
            SELECT m.id, m.slug, m.name, m.instagram, m.whatsapp, m.city, m.address, m.seller_kind, m.description_az,
                   m.description_en, m.description_ru, m.status, m.link_expires_at, m.store_id, m.claimed_at,
                   m.opening_hours
            FROM sample_stores m LEFT JOIN stores s ON s.id = m.store_id
            """;

    private static final String PUBLIC = """
             WHERE m.status = 'OPEN' AND (m.claimed_at IS NULL OR (s.id IS NOT NULL AND s.approved_at IS NULL))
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

    /** Pages whose store is approved and has their address now. */
    public List<StoreRow> approvedPages() {
        return jdbc.query(SELECT_STORE + " WHERE m.status = 'OPEN' AND s.status = 'APPROVED' AND s.slug = m.slug"
                + " ORDER BY m.id", SampleStores::store);
    }

    public String storeWhatsapp(long storeId) {
        return jdbc.queryForObject("SELECT whatsapp FROM stores WHERE id = ?", String.class, storeId);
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
                                           description_az, description_en, description_ru, opening_hours)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, d.slug(), d.name(), d.instagram(), d.whatsapp(), d.city(), d.address(),
                d.kind().name(), d.descriptionAz(), d.descriptionEn(), d.descriptionRu(), d.openingHours());
    }

    /** Hours that the package does not name stay: older packages have no such column. */
    public void update(long id, StoreData d) {
        jdbc.update("""
                UPDATE sample_stores SET name = ?, instagram = ?, whatsapp = ?, city = ?, address = ?, seller_kind = ?,
                       description_az = ?, description_en = ?, description_ru = ?,
                       opening_hours = coalesce(?, opening_hours)
                WHERE id = ?
                """, d.name(), d.instagram(), d.whatsapp(), d.city(), d.address(), d.kind().name(),
                d.descriptionAz(), d.descriptionEn(), d.descriptionRu(), d.openingHours(), id);
    }

    public void setStatus(long id, SampleStatus status) {
        jdbc.update("UPDATE sample_stores SET status = ? WHERE id = ?", status.name(), id);
    }

    public void delete(long id) {
        jdbc.update("DELETE FROM sample_stores WHERE id = ?", id);
    }

    /** The store has not finished the product p yet: still a draft, or its product r was never published. */
    private static final String WAITING = """
            CASE WHEN r.id IS NULL THEN p.draft_id IS NOT NULL
                 ELSE r.deleted_at IS NULL AND r.published_at IS NULL END""";

    /**
     * The store of page m has it for good: approved (however it stands now), or gone with its account. A page with a
     * product the store has not finished waits for it (#699): the site shows it, and it gets its prepared photos.
     */
    private static final String OVER = """
            FROM sample_stores m LEFT JOIN stores s ON s.id = m.store_id
            WHERE m.claimed_at IS NOT NULL AND (s.id IS NULL OR s.approved_at IS NOT NULL)
              AND GREATEST(m.claimed_at, s.approved_at) < ?
              AND NOT EXISTS (SELECT 1 FROM sample_products p LEFT JOIN products r ON r.id = p.product_id
                              WHERE p.sample_store_id = m.id AND p.hidden_by IS NULL AND """ + " " + WAITING + ")";

    /** Pages that were taken over for good before {@code before} and have nothing left to finish. */
    public List<Long> overSince(Instant before) {
        return jdbc.queryForList("SELECT m.id " + OVER + " ORDER BY m.id", Long.class, timestamp(before));
    }

    public boolean isOverSince(long id, Instant before) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 " + OVER + " AND m.id = ?)",
                Boolean.class, timestamp(before), id));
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

    /**
     * Takes back what the refused store {@code fromStoreId} had of the page, after {@link #moveDrafts}: its drafts of
     * values alone, the shared photos and clips on its products, and the links to both.
     */
    public void takeBack(long id, long fromStoreId) {
        jdbc.update("""
                DELETE FROM product_drafts d USING sample_products p
                WHERE p.sample_store_id = ? AND d.id = p.draft_id AND d.source = 'TEXT' AND d.store_id = ?
                """, id, fromStoreId);
        takeBackPhotos(id);
        jdbc.update("UPDATE sample_products SET product_id = NULL WHERE sample_store_id = ?", id);
    }

    /** The shared photos and clips of the page leave the products of the store that has them. */
    public void takeBackPhotos(long id) {
        jdbc.update("""
                DELETE FROM product_images o USING sample_images i JOIN sample_products p ON p.id = i.sample_product_id
                WHERE p.sample_store_id = ? AND o.storage_key = i.storage_key
                """, id);
        jdbc.update("""
                UPDATE products r SET video_key = NULL, video_content_type = NULL, video_size_bytes = NULL,
                       video_duration_ms = NULL, video_width = NULL, video_height = NULL, video_ai_generated = NULL
                FROM sample_videos v JOIN sample_products p ON p.id = v.sample_product_id
                WHERE p.sample_store_id = ? AND r.video_key = v.storage_key
                """, id);
        jdbc.update("""
                UPDATE sample_images i SET handed_over = FALSE FROM sample_products p
                WHERE p.id = i.sample_product_id AND p.sample_store_id = ? AND i.ai_generated
                """, id);
        jdbc.update("""
                UPDATE sample_videos v SET handed_over = FALSE FROM sample_products p
                WHERE p.id = v.sample_product_id AND p.sample_store_id = ?
                """, id);
    }

    /** Whether the store that took the page over was ever approved. */
    public boolean everApproved(long id) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM sample_stores m JOIN stores s ON s.id = m.store_id
                               WHERE m.id = ? AND s.approved_at IS NOT NULL)
                """, Boolean.class, id));
    }

    /** An admin turned down the product made of it: the prepared version is not shown again either. */
    public void refuseProduct(long storeProductId) {
        jdbc.update("UPDATE sample_products SET product_id = NULL, draft_id = NULL WHERE product_id = ?",
                storeProductId);
    }

    /** The draft {@code storeId} has of the product, if it got one from a store before it. */
    public Optional<Long> draftOf(long productId, long storeId) {
        return one(jdbc.queryForList("""
                SELECT d.id FROM sample_products p JOIN product_drafts d ON d.id = p.draft_id
                WHERE p.id = ? AND d.store_id = ?
                """, Long.class, productId, storeId));
    }

    public void setDraft(long productId, long draftId) {
        jdbc.update("UPDATE sample_products SET draft_id = ? WHERE id = ?", draftId, productId);
    }

    /** The seller sent the photo that was asked for: its draft stands for the product now, not the values alone. */
    public void replaceDraft(long fromDraftId, long toDraftId, long storeId) {
        jdbc.update("""
                UPDATE sample_products p SET draft_id = ? FROM product_drafts d
                WHERE p.draft_id = ? AND d.id = p.draft_id AND d.store_id = ?
                """, toDraftId, fromDraftId, storeId);
    }

    /** The store makes {@code storeProductId} of the draft. */
    public void setProduct(long draftId, long storeProductId) {
        jdbc.update("UPDATE sample_products SET product_id = ? WHERE draft_id = ?", storeProductId, draftId);
    }

    /** The prepared photos of the product a store made of a sample product that it does not have yet, in page order. */
    public List<ImageRow> imagesFor(long storeProductId) {
        return jdbc.query("""
                SELECT i.* FROM sample_images i JOIN sample_products p ON p.id = i.sample_product_id
                WHERE p.product_id = ? AND p.hidden_by IS NULL AND i.ai_generated AND NOT i.handed_over
                ORDER BY i.position, i.id
                """, SampleStores::image, storeProductId);
    }

    public Optional<VideoRow> videoFor(long storeProductId) {
        return one(jdbc.query("""
                SELECT v.* FROM sample_videos v JOIN sample_products p ON p.id = v.sample_product_id
                WHERE p.product_id = ? AND p.hidden_by IS NULL AND NOT v.handed_over
                """, SampleStores::video, storeProductId));
    }

    public void markVideoHandedOver(long videoId) {
        jdbc.update("UPDATE sample_videos SET handed_over = TRUE WHERE id = ?", videoId);
    }

    /**
     * Products of a page the store took over that it has not finished: still a draft, or made into a product that was
     * never published. A product it deleted or did not want is not one of them.
     */
    public List<Long> waitingProducts(long id) {
        return jdbc.queryForList("""
                SELECT p.id FROM sample_products p LEFT JOIN products r ON r.id = p.product_id
                WHERE p.sample_store_id = ? AND """ + " " + WAITING, Long.class, id);
    }

    /** How many products a link brings its store: every one, also after a refused store worked on them. */
    public int handedByLink(StoreRow page) {
        return jdbc.queryForObject("SELECT count(*) FROM sample_products WHERE sample_store_id = ?", Integer.class,
                page.id());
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

    /** Categories that have others under them: a product needs one of those, so the chat asks which. */
    public Set<String> groupCategories() {
        return Set.copyOf(jdbc.queryForList(
                "SELECT DISTINCT g.slug FROM categories g JOIN categories c ON c.parent_id = g.id", String.class));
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

    public void deleteProduct(long id) {
        jdbc.update("DELETE FROM sample_products WHERE id = ?", id);
    }

    /**
     * Pages that may be the same store: the address, the Instagram page or the number is the same.
     */
    public List<StoreRow> alike(String slug, String instagram, String whatsapp) {
        return jdbc.query(SELECT_STORE + " WHERE m.slug = ? OR lower(m.instagram) = lower(?) OR m.whatsapp = ?"
                + " ORDER BY m.id", SampleStores::store, slug, instagram, whatsapp);
    }

    /** A store of the site itself, as far as it is needed to tell whether it is the same one. */
    public record Joined(String slug, String name, boolean sameContact) {
    }

    /** Stores that joined and have the address, the Instagram page or the number; a refused one is not on the site. */
    public List<Joined> joined(String slug, String instagram, String whatsapp) {
        return jdbc.query("""
                SELECT slug, name,
                       COALESCE(lower(instagram) = lower(?), FALSE) OR COALESCE(whatsapp = ?, FALSE) AS same_contact
                FROM stores
                WHERE status <> 'REJECTED' AND (slug = ? OR lower(instagram) = lower(?) OR whatsapp = ?)
                ORDER BY same_contact DESC, id
                """, (rs, i) -> new Joined(rs.getString("slug"), rs.getString("name"), rs.getBoolean("same_contact")),
                instagram, whatsapp, slug, instagram, whatsapp);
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
                        rs.getString("description_en"), rs.getString("description_ru"),
                        rs.getString("opening_hours")),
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
                rs.getInt("height"), rs.getBoolean("ai_generated"), rs.getBoolean("handed_over"),
                rs.getString("skin_mask_key"));
    }

    private static VideoRow video(ResultSet rs, int row) throws SQLException {
        return new VideoRow(rs.getLong("id"), rs.getLong("sample_product_id"), rs.getString("sha256"),
                rs.getString("storage_key"), rs.getString("content_type"), rs.getInt("duration_ms"),
                rs.getInt("width"), rs.getInt("height"), rs.getBoolean("ai_generated"),
                rs.getBoolean("handed_over"));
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
