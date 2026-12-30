package az.jeparla.intake;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.notification.SupportProperties;
import az.jeparla.product.CatalogLocks;
import az.jeparla.store.Store;
import jakarta.persistence.EntityManager;
import java.time.Duration;
import java.time.Instant;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The notices of the catalog intake. A change that may make something wait for the Jeparla team is wrapped in
 * {@link #lockAndCheck} and {@link #changed}, both in the transaction of the change: the store row is locked, so
 * uploads of one store take turns, and a notice is sent once however many photos arrive at the same time.
 *
 * <ul>
 *   <li><b>Admins</b> hear once when a store goes from "nothing waits" to "something waits" (a batch), not per photo,
 *       and at most once in {@link #ADMIN_NOTICE_GAP} per store: a batch that starts sooner is told by
 *       {@link IntakeNoticeJob} when the gap is over.</li>
 *   <li><b>The seller</b> hears once, ever, when the store has {@value #PHOTO_GOAL} original photos. The sentence
 *       about speeding it up is there only when a support phone is configured ({@link SupportProperties#phone}).</li>
 * </ul>
 */
@Service
public class IntakeService {

    /** Original photos after which the seller gets the notice. */
    public static final int PHOTO_GOAL = 30;

    /** What the seller writes to the support number: the same words in every language, the team looks for them. */
    public static final String SPEED_UP_TEXT = "kataloqu yüklədim";

    static final Duration ADMIN_NOTICE_GAP = Duration.ofHours(1);

    private static final String PRODUCTS_LINK = "/merchant/products";

    private final IntakeStore intake;
    private final UserRepository users;
    private final NotificationService notifications;
    private final SupportProperties support;
    private final MessageSource messages;
    private final EntityManager entityManager;
    private final CatalogLocks locks;
    private final IntakeProperties properties;

    public IntakeService(IntakeStore intake, UserRepository users, NotificationService notifications,
            SupportProperties support, MessageSource messages, EntityManager entityManager, CatalogLocks locks,
            IntakeProperties properties) {
        this.properties = properties;
        this.locks = locks;
        this.intake = intake;
        this.users = users;
        this.notifications = notifications;
        this.support = support;
        this.messages = messages;
        this.entityManager = entityManager;
    }

    /**
     * Locks the store until the transaction ends ({@link CatalogLocks}, read again: an admin may have approved it
     * meanwhile); whether something of it waits now. Call before the change: unsaved changes of the store are lost.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean lockAndCheck(long storeId) {
        locks.lock(entityManager.find(Store.class, storeId));
        return intake.waiting(storeId).isPresent();
    }

    /**
     * After the change: starts a batch when something waits now and nothing did before, and sends the notices that
     * are due.
     *
     * @param waitedBefore what {@link #lockAndCheck} returned
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void changed(Store store, boolean waitedBefore, Instant now) {
        entityManager.flush();
        long storeId = store.getId();
        if (intake.waiting(storeId).isPresent()) {
            if (!waitedBefore) {
                intake.startBatch(storeId, now);
            } else {
                intake.startFirstBatch(storeId, now);
            }
            tellAdmins(store, now);
        }
        if (intake.originalPhotos(storeId) >= PHOTO_GOAL && intake.claimPhotoNotice(storeId, now)) {
            notifications.notify(store.getOwner(), NotificationKind.CATALOG_PHOTOS_REACHED, locale -> {
                String hurry = support.phone().isEmpty() ? "" : " " + messages.getMessage(
                        "notification.catalog_photos_reached.speed_up",
                        new Object[] {support.phoneDisplay(), SPEED_UP_TEXT}, locale);
                return new Object[] {String.valueOf(PHOTO_GOAL), hurry};
            }, null, PRODUCTS_LINK);
        }
    }

    /** Tells the admins about a batch whose notice had to wait, if its uploads still wait; whether it did. */
    @Transactional
    public boolean tellAdminsLater(long storeId, Instant now) {
        return lockAndCheck(storeId) && tellAdmins(entityManager.find(Store.class, storeId), now);
    }

    private boolean tellAdmins(Store store, Instant now) {
        if (!intake.claimAdminNotice(store.getId(), now, now.minus(ADMIN_NOTICE_GAP))) {
            return false;
        }
        for (User admin : users.findActiveAdmins()) {
            notifications.notify(admin, NotificationKind.STORE_UPLOADS_ARRIVED,
                    locale -> new Object[] {store.getName(), String.valueOf(properties.hours())}, null, "/admin/intake/" + store.getId());
        }
        return true;
    }
}
