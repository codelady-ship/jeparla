package az.jeparla.clip;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.common.i18n.Language;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.product.Product;
import jakarta.persistence.EntityManager;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The approved products that wait for a clip, in {@code products.clip_*} (V89). Nothing puts a product here: it
 * waits when it and its store are APPROVED and its photos are not the ones its clip was made from
 * (after {@link #REORDER_AFTER} when none of them is new). Plain SQL: the entity only
 * reads these columns, so a seller who edits the product meanwhile never writes an old state back.
 */
@Component
class ClipQueue {

    static final int MAX_ATTEMPTS = 3;
    /** A clip takes minutes; one that runs this long was cut off by a restart. */
    static final Duration STUCK_AFTER = Duration.ofMinutes(45);
    /** Pause after a clip that failed, and after a storage outage. */
    static final Duration RETRY_AFTER = Duration.ofMinutes(5);

    /**
     * A FAILED product gets one more attempt this often (#423): its photos are fine for the buyers, so nobody changes
     * them, and what broke may be repaired by a later version.
     */
    static final Duration FAILED_RETRY_AFTER = Duration.ofDays(7);

    /**
     * Pause between clips of a product whose photos only changed places. A new photo is reviewed by an admin first; a
     * new order is not, so without this a seller could keep the server rendering by swapping two photos.
     */
    static final Duration REORDER_AFTER = Duration.ofHours(24);

    /** A product to film; {@code storageKeys} of {@code imageIds}, in the order they are shown. */
    record Job(long productId, long storeId, List<Long> imageIds, List<String> storageKeys) {
    }

    private final JdbcTemplate jdbc;
    private final EntityManager entityManager;
    private final UserRepository users;
    private final NotificationService notifications;
    private final Clock clock;

    ClipQueue(JdbcTemplate jdbc, EntityManager entityManager, UserRepository users,
            NotificationService notifications, Clock clock) {
        this.jdbc = jdbc;
        this.entityManager = entityManager;
        this.users = users;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** The first original, studio and on-model photo of a product, without the kinds it does not have. */
    private static final String SHOTS = """
            array_remove(ARRAY[
                (SELECT i.id FROM product_images i WHERE i.product_id = p.id AND NOT i.ai_generated
                 ORDER BY i.sort_order, i.id LIMIT 1),
                (SELECT i.id FROM product_images i WHERE i.product_id = p.id AND i.ai_generated AND NOT i.on_model
                 ORDER BY i.sort_order, i.id LIMIT 1),
                (SELECT i.id FROM product_images i WHERE i.product_id = p.id AND i.on_model
                 ORDER BY i.sort_order, i.id LIMIT 1)], NULL)""";

    private static final String WAITING = """
            FROM products p CROSS JOIN LATERAL (SELECT\s""" + SHOTS + """
             AS ids) shots
            WHERE p.status = 'APPROVED' AND p.deleted_at IS NULL AND p.video_key IS NULL
              AND cardinality(shots.ids) > 0
              AND EXISTS (SELECT 1 FROM stores s WHERE s.id = p.store_id AND s.status = 'APPROVED')
              AND NOT EXISTS (SELECT 1 FROM product_images d WHERE d.product_id = p.id
                              AND d.storage_key LIKE 'demo/%')
              AND p.clip_status <> 'RUNNING'
              AND (p.clip_status = 'PENDING' OR (p.clip_status = 'FAILED' AND p.clip_next_at <= ?)
                   OR (p.clip_image_ids IS DISTINCT FROM shots.ids
                   AND (p.clip_started_at <= ?
                        OR EXISTS (SELECT 1 FROM product_images n WHERE n.id = ANY (shots.ids)
                                   AND n.created_at > p.clip_started_at))))
              AND (p.clip_next_at IS NULL OR p.clip_next_at <= ? OR p.clip_status = 'FAILED')
            """;

    @Transactional(readOnly = true)
    public boolean hasWork() {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 " + WAITING + ")", Boolean.class,
                now(), reorderLimit(), now()));
    }

    /** Takes the next product, new ones before repeated ones; several instances never take the same one. */
    @Transactional
    public Optional<Job> claim() {
        record Taken(long productId, long storeId, List<Long> imageIds) {
        }
        List<Taken> taken = jdbc.query("""
                UPDATE products t
                SET clip_status = 'RUNNING', clip_started_at = ?, clip_next_at = NULL, clip_image_ids = next.ids,
                    clip_attempts = CASE WHEN t.clip_image_ids IS DISTINCT FROM next.ids THEN 1
                                         ELSE t.clip_attempts + 1 END
                FROM (SELECT p.id, shots.ids
                """ + WAITING + """
                      ORDER BY p.clip_attempts, p.published_at DESC, p.id LIMIT 1 FOR UPDATE OF p SKIP LOCKED) next
                WHERE t.id = next.id
                RETURNING t.id, t.store_id, t.clip_image_ids
                """,
                (rs, n) -> new Taken(rs.getLong(1), rs.getLong(2),
                        Arrays.asList((Long[]) rs.getArray(3).getArray())),
                now(), now(), reorderLimit(), now());
        return taken.stream().findFirst().map(t -> {
            List<String> keys = new ArrayList<>();
            for (Long imageId : t.imageIds()) {
                keys.addAll(jdbc.queryForList("SELECT storage_key FROM product_images WHERE id = ?", String.class,
                        imageId));
            }
            return new Job(t.productId(), t.storeId(), t.imageIds(), keys);
        });
    }

    /**
     * Records the published clip. Empty when a photo was removed or the product taken again meanwhile; otherwise
     * the file it replaces, if there was one.
     */
    @Transactional
    public Optional<Replaced> ready(Job job, String clipKey, long sizeBytes) {
        String ids = array(job.imageIds());
        List<Replaced> old = jdbc.query("SELECT clip_key FROM products WHERE id = ? AND clip_status = 'RUNNING'"
                + " AND clip_image_ids = ?::bigint[] FOR UPDATE", (rs, n) -> new Replaced(rs.getString(1)),
                job.productId(), ids);
        if (old.isEmpty()) {
            return Optional.empty();
        }
        jdbc.update("""
                UPDATE products SET clip_status = 'READY', clip_key = ?, clip_size_bytes = ?,
                    clip_key_image_ids = clip_image_ids,
                    clip_ai_generated = EXISTS (SELECT 1 FROM product_images i
                                                WHERE i.id = ANY (?::bigint[]) AND i.ai_generated)
                WHERE id = ?
                """, clipKey, sizeBytes, ids, job.productId());
        return Optional.of(old.getFirst());
    }

    /** @param key the file of the clip before, or null */
    record Replaced(String key) {
    }

    /**
     * Back to the queue for later, or from the last attempt on FAILED until {@link #FAILED_RETRY_AFTER}. The admins
     * are told once, not after every later attempt.
     */
    @Transactional
    public void failed(long productId) {
        List<Integer> attempts = jdbc.queryForList("""
                UPDATE products
                SET clip_status = CASE WHEN clip_attempts >= ? THEN 'FAILED' ELSE 'PENDING' END,
                    clip_next_at = CASE WHEN clip_attempts >= ? THEN ?::timestamptz ELSE ?::timestamptz END
                WHERE id = ? AND clip_status = 'RUNNING' RETURNING clip_attempts
                """, Integer.class, MAX_ATTEMPTS, MAX_ATTEMPTS,
                Timestamp.from(clock.instant().plus(FAILED_RETRY_AFTER)), later(), productId);
        if (attempts.contains(MAX_ATTEMPTS)) {
            notifyFailed(productId);
        }
    }

    /** Back to the queue for later without costing an attempt: the server was at fault, not the photos (#423). */
    @Transactional
    public void postpone(long productId) {
        jdbc.update("UPDATE products SET clip_status = 'PENDING', clip_attempts = greatest(clip_attempts - 1, 0),"
                + " clip_next_at = ? WHERE id = ? AND clip_status = 'RUNNING'", later(), productId);
    }

    /** Products left RUNNING by a restart. */
    @Transactional
    public void releaseStuck() {
        Instant limit = clock.instant().minus(STUCK_AFTER);
        for (Long id : jdbc.queryForList("SELECT id FROM products WHERE clip_status = 'RUNNING'"
                + " AND clip_started_at < ? FOR UPDATE SKIP LOCKED", Long.class, Timestamp.from(limit))) {
            failed(id);
        }
    }

    private Timestamp now() {
        return Timestamp.from(clock.instant());
    }

    private Timestamp reorderLimit() {
        return Timestamp.from(clock.instant().minus(REORDER_AFTER));
    }

    private Timestamp later() {
        return Timestamp.from(clock.instant().plus(RETRY_AFTER));
    }

    private static String array(List<Long> ids) {
        return ids.stream().map(String::valueOf).collect(Collectors.joining(",", "{", "}"));
    }

    /** To the admins only: they approved these photos, so the seller has nothing to correct (#423). */
    private void notifyFailed(long productId) {
        Product product = entityManager.find(Product.class, productId);
        if (product == null || product.isDeleted()) {
            return;
        }
        for (User admin : users.findActiveAdmins()) {
            notifications.notify(admin, NotificationKind.ADMIN_PHOTO_CLIP_FAILED,
                    locale -> new Object[] {product.getStore().getName(), product.getName().in(Language.of(locale))},
                    null, "/admin/products");
        }
    }
}
