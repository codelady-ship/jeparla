package az.jeparla.product;

import az.jeparla.store.Store;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.hibernate.Hibernate;
import org.hibernate.LockMode;
import org.hibernate.Session;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Row locks of the catalog (#379, #389, #392), held until the transaction ends. The one order everybody follows:
 *
 * <ol>
 *   <li>the store row,</li>
 *   <li>the product row,</li>
 *   <li>the product's variants by id ({@link ProductVariantRepository#findLiveByProductIdInForUpdate}).</li>
 * </ol>
 *
 * <p>An update of a product writes all its columns, so every change of a product that already exists, by its seller or
 * by an admin, starts here: the rows are read again after the lock and never write back what another request changed
 * meanwhile. Since the store comes first, the products of one store (also a gold and silver pair) need no order among
 * themselves. A review row of a store (document, suspension request) is locked after the store ({@link #lockReview}).
 * The price jobs lock variants only and never ask for a store or product row afterwards, so they cannot deadlock
 * with this order.
 *
 * <p>A request waits at most {@value #WAIT} for each lock of its transaction (#388), because it holds one of the few
 * pool connections meanwhile; then it fails with a {@code PessimisticLockingFailureException}, answered as 409
 * {@code busy}. Being a {@code @Repository} is what translates the JPA exception.
 *
 * <p>Call before anything is changed: unsaved changes of the locked entity are dropped.
 */
@Repository
public class CatalogLocks {

    /** Longer than attaching a video, which checks and copies the file while it holds the store. */
    static final String WAIT = "5s";

    private final EntityManager entityManager;
    private final JdbcTemplate jdbc;

    public CatalogLocks(EntityManager entityManager, JdbcTemplate jdbc) {
        this.entityManager = entityManager;
        this.jdbc = jdbc;
    }

    /** Locks the store and reads it again. */
    public void lock(Store store) {
        lockAndRead(store);
    }

    /** Locks the product's store, then the product, and reads both again. */
    public void lock(Product product) {
        lockAndRead(product.getStore());
        lockAndRead(product);
    }

    /** Locks a row that records a decision about {@code store}, after the store, and reads both again. */
    public void lockReview(Store store, Object review) {
        lockAndRead(store);
        lockAndRead(review);
    }

    private void lockAndRead(Object entity) {
        Object row = Hibernate.unproxy(entity);
        if (entityManager.unwrap(Session.class).getCurrentLockMode(row).greaterThan(LockMode.READ)) {
            // Locked earlier in this transaction: nobody else could change it since.
            return;
        }
        jdbc.queryForObject("SELECT set_config('lock_timeout', ?, true)", String.class, WAIT);
        entityManager.refresh(row, LockModeType.PESSIMISTIC_WRITE);
    }
}
