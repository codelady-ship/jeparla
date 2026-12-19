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
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The photos that wait for a clip, in {@code product_images.clip_*}. Plain SQL: the entities only read these
 * columns, so a seller who reorders the photos meanwhile never writes an old state back.
 */
@Component
class ClipQueue {

    static final int MAX_ATTEMPTS = 3;
    /** A clip takes minutes; one that runs this long was cut off by a restart. */
    static final Duration STUCK_AFTER = Duration.ofMinutes(45);

    /** A photo to film. */
    record Photo(long imageId, long productId, long storeId, String storageKey) {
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

    @Transactional(readOnly = true)
    public boolean hasWork() {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (" + WAITING + ")", Boolean.class));
    }

    private static final String WAITING = """
            SELECT i.id FROM product_images i JOIN products p ON p.id = i.product_id
            WHERE i.clip_status = 'PENDING' AND p.deleted_at IS NULL AND i.storage_key NOT LIKE 'demo/%'""";

    /** Takes the next photo, new ones before repeated ones; several instances never take the same one. */
    @Transactional
    public Optional<Photo> claim() {
        List<Photo> taken = jdbc.query("""
                UPDATE product_images t
                SET clip_status = 'RUNNING', clip_attempts = clip_attempts + 1, clip_started_at = ?
                FROM products p
                WHERE p.id = t.product_id AND t.id = (
                """ + WAITING + """

                    ORDER BY i.clip_attempts, i.created_at DESC, i.id LIMIT 1 FOR UPDATE OF i SKIP LOCKED)
                RETURNING t.id, t.product_id, p.store_id, t.storage_key
                """,
                (rs, n) -> new Photo(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getString(4)),
                Timestamp.from(clock.instant()));
        return taken.stream().findFirst();
    }

    /** Records the published clip; false when the photo was removed or taken again meanwhile. */
    @Transactional
    public boolean ready(Photo photo, String clipKey, long sizeBytes) {
        return jdbc.update("""
                UPDATE product_images SET clip_status = 'READY', clip_key = ?, clip_size_bytes = ?
                WHERE id = ? AND clip_status = 'RUNNING'
                """, clipKey, sizeBytes, photo.imageId()) == 1;
    }

    /** Back to the queue, or after the last attempt FAILED with a notice to the admins and the seller. */
    @Transactional
    public void failed(long imageId) {
        List<String> status = jdbc.queryForList("""
                UPDATE product_images
                SET clip_status = CASE WHEN clip_attempts >= ? THEN 'FAILED' ELSE 'PENDING' END
                WHERE id = ? AND clip_status = 'RUNNING' RETURNING clip_status
                """, String.class, MAX_ATTEMPTS, imageId);
        if (status.contains("FAILED")) {
            notifyFailed(imageId);
        }
    }

    /** Photos left RUNNING by a restart. */
    @Transactional
    public void releaseStuck() {
        Instant limit = clock.instant().minus(STUCK_AFTER);
        for (Long id : jdbc.queryForList("SELECT id FROM product_images WHERE clip_status = 'RUNNING'"
                + " AND clip_started_at < ? FOR UPDATE SKIP LOCKED", Long.class, Timestamp.from(limit))) {
            failed(id);
        }
    }

    /** One notice per product, however many of its photos fail. */
    private void notifyFailed(long imageId) {
        Long productId = jdbc.queryForObject("SELECT product_id FROM product_images WHERE id = ?", Long.class, imageId);
        Integer failed = jdbc.queryForObject(
                "SELECT count(*) FROM product_images WHERE product_id = ? AND clip_status = 'FAILED'", Integer.class,
                productId);
        Product product = entityManager.find(Product.class, productId);
        if (product == null || product.isDeleted() || failed == null || failed > 1) {
            return;
        }
        notifications.notify(product.getStore().getOwner(), NotificationKind.PHOTO_CLIP_FAILED,
                locale -> new Object[] {product.getName().in(Language.of(locale))}, null,
                "/merchant/products/" + productId + "/edit");
        for (User admin : users.findActiveAdmins()) {
            notifications.notify(admin, NotificationKind.ADMIN_PHOTO_CLIP_FAILED,
                    locale -> new Object[] {product.getStore().getName(), product.getName().in(Language.of(locale))},
                    null, "/admin/products");
        }
    }
}
