package az.jeparla.pricealert;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.auth.UserStatus;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.ProductFirstPublished;
import az.jeparla.product.dto.ProductSummaryDto;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * News of the stores a buyer likes (#365): when a product is published for the first time, every buyer with another
 * product of that store in their favourites gets a {@link NotificationKind#STORE_NEW_PRODUCT} notice, at most one per
 * store in {@link #DEDUPE}. "Likes" is a favourite product: the site has no store follow. In-app always, email unless
 * the buyer turned price and store emails off (and only to a confirmed address), push when subscribed. Buyers who
 * turned store news off get nothing. Runs after the admin's decision commits, in its own transaction, so a failure
 * here never undoes the approval.
 */
@Component
public class StoreNewsNotifier {

    /** At most one store-news notice per buyer and store in this time. */
    static final Duration DEDUPE = Duration.ofHours(24);

    private static final Logger log = LoggerFactory.getLogger(StoreNewsNotifier.class);

    private final StoreNewsStore store;
    private final ProductCatalogService catalog;
    private final UserRepository users;
    private final PriceAlertSettingsRepository settings;
    private final NotificationService notifications;
    private final TransactionTemplate tx;
    private final Clock clock;

    public StoreNewsNotifier(StoreNewsStore store, ProductCatalogService catalog, UserRepository users,
            PriceAlertSettingsRepository settings, NotificationService notifications,
            PlatformTransactionManager transactions, Clock clock) {
        this.store = store;
        this.catalog = catalog;
        this.users = users;
        this.settings = settings;
        this.notifications = notifications;
        this.tx = new TransactionTemplate(transactions);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.clock = clock;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onFirstPublished(ProductFirstPublished event) {
        try {
            Integer told = tx.execute(status -> notifyFans(event.productId(), event.storeId()));
            if (told != null && told > 0) {
                log.info("Store news: {} buyers told about product {}", told, event.productId());
            }
        } catch (RuntimeException e) {
            log.warn("Store news for product {} failed: {}", event.productId(), e.getClass().getSimpleName());
        }
    }

    /** Tells the fans of the store about the product; returns how many. Call inside a transaction. */
    int notifyFans(long productId, long storeId) {
        List<ProductSummaryDto> listed = catalog.byIds(List.of(productId));
        if (listed.isEmpty()) {
            return 0;
        }
        ProductSummaryDto product = listed.getFirst();
        Instant now = clock.instant();
        Instant since = now.minus(DEDUPE);
        List<Long> fans = store.fans(storeId, productId, since);
        if (fans.isEmpty()) {
            return 0;
        }
        Set<Long> noEmail = new HashSet<>(settings.findEmailDisabled(fans));
        String link = "/stores/" + product.store().slug();
        int told = 0;
        for (User user : users.findAllById(fans)) {
            if (user.getStatus() != UserStatus.ACTIVE || !store.claim(user.getId(), storeId, now, since)) {
                continue;
            }
            notifications.notify(user, NotificationKind.STORE_NEW_PRODUCT,
                    locale -> new Object[] {product.store().name(), PriceDropService.name(product.name(), locale)},
                    null, link, PriceDropService.wantsEmail(user, noEmail));
            told++;
        }
        return told;
    }
}
