package az.jeparla.pricealert;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.auth.UserStatus;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.pricealert.StockNoticeStore.Change;
import az.jeparla.pricealert.StockNoticeStore.Watcher;
import az.jeparla.product.CatalogMapper;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.StockStatus;
import az.jeparla.product.dto.ProductSummaryDto;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/**
 * Stock notices (#360): a buyer with a product in the cart or favourites is told when the seller marked all of it out
 * of stock, and when it is in stock again. Only from the stock the seller set: the site has no piece count, so there is
 * no "few left" notice. A buyer gets at most one notice about a product on a day in Baku, price and stock together; when
 * the stock changes after it, the next day's run tells them if what they know is no longer true. Hidden products and blocked accounts get
 * nothing. {@link StockNoticeJob} runs the batches, each in its own transaction.
 */
@Service
public class StockNoticeService {

    /** A product whose stock changed within this time waits: a seller who corrects a slip sends no notice. */
    static final Duration SETTLE = Duration.ofMinutes(5);

    /** Products of one batch. */
    static final int BATCH = 100;

    /** What one batch did. */
    public record BatchResult(int products, int notified, boolean more) {
    }

    private final StockNoticeStore store;
    private final ProductCatalogService catalog;
    private final UserRepository users;
    private final PriceAlertSettingsRepository settings;
    private final NotificationService notifications;

    public StockNoticeService(StockNoticeStore store, ProductCatalogService catalog, UserRepository users,
            PriceAlertSettingsRepository settings, NotificationService notifications) {
        this.store = store;
        this.catalog = catalog;
        this.users = users;
        this.settings = settings;
        this.notifications = notifications;
    }

    /** Handles the next products with a settled stock change. Call inside a transaction. */
    public BatchResult changeBatch(Instant now) {
        List<Long> productIds = store.changedProducts(now.minus(SETTLE), BATCH);
        if (productIds.isEmpty()) {
            return new BatchResult(0, 0, false);
        }
        List<Change> changes = store.changes(productIds);
        Map<Long, List<Change>> byProduct = changes.stream().collect(Collectors.groupingBy(Change::productId));
        int notified = 0;
        for (ProductSummaryDto product : catalog.byIds(productIds)) {
            List<Change> own = byProduct.getOrDefault(product.id(), List.of());
            if (!own.isEmpty()) {
                notified += tell(product, statusBefore(product.id(), own), own.getLast().createdAt(), now);
            }
        }
        if (!changes.isEmpty()) {
            store.deleteChanges(changes.stream().map(Change::id).toList());
        }
        return new BatchResult(productIds.size(), notified, productIds.size() == BATCH);
    }

    /** Looks again at products whose stock changed after that day's notice. Call inside a transaction. */
    public BatchResult pendingBatch(Instant now) {
        Instant today = today(now);
        List<Long> productIds = store.pendingProducts(today, BATCH);
        if (productIds.isEmpty()) {
            return new BatchResult(0, 0, false);
        }
        int notified = 0;
        for (ProductSummaryDto product : catalog.byIds(productIds)) {
            notified += tell(product, null, null, now);
        }
        productIds.forEach(id -> store.clearPending(id, today));
        return new BatchResult(productIds.size(), notified, productIds.size() == BATCH);
    }

    /** The availability before the first waiting change, as the catalog computes it; null without a variant then. */
    private StockStatus statusBefore(long productId, List<Change> changes) {
        Map<Long, StockStatus> variants = new HashMap<>(store.variantStatuses(productId));
        Set<Long> seen = new HashSet<>();
        for (Change change : changes) {
            if (!seen.add(change.variantId())) {
                continue;
            }
            if (change.previous() == null) {
                variants.remove(change.variantId());
            } else {
                variants.put(change.variantId(), change.previous());
            }
        }
        return variants.isEmpty() ? null : CatalogMapper.availability(variants.values());
    }

    /**
     * Tells the product's watchers whose last known availability is no longer true.
     *
     * @param before    the availability before the change; null together with {@code changedAt} for a pending notice:
     *                  then only buyers who were told something before are looked at
     * @param changedAt when the stock changed last; who added the product later saw it like this
     */
    private int tell(ProductSummaryDto product, StockStatus before, Instant changedAt, Instant now) {
        StockStatus status = product.stockStatus();
        Instant today = today(now);
        Set<Long> toNotify = new HashSet<>();
        for (Watcher watcher : store.watchers(product.id(), today)) {
            StockStatus known = null;
            if (watcher.told() != null && !watcher.toldAt().isBefore(watcher.addedAt())) {
                known = watcher.told();
            } else if (changedAt != null && watcher.addedAt().isBefore(changedAt)) {
                known = before;
            }
            if (!isNews(known, status)) {
                continue;
            }
            if (watcher.priceToday() || watcher.toldAt() != null && !watcher.toldAt().isBefore(today)) {
                store.markPending(watcher.userId(), product.id(), known, now);
            } else {
                toNotify.add(watcher.userId());
            }
        }
        if (toNotify.isEmpty()) {
            return 0;
        }
        NotificationKind kind = status == StockStatus.OUT_OF_STOCK ? NotificationKind.PRODUCT_OUT_OF_STOCK
                : NotificationKind.PRODUCT_BACK_IN_STOCK;
        String price = PriceDropService.money(new BigDecimal(product.priceFrom().amount()),
                product.priceFrom().currency());
        Set<Long> noEmail = new HashSet<>(settings.findEmailDisabled(toNotify));
        int notified = 0;
        for (User user : users.findAllById(toNotify)) {
            if (user.getStatus() != UserStatus.ACTIVE) {
                continue;
            }
            notifications.notify(user, kind,
                    locale -> new Object[] {PriceDropService.name(product.name(), locale), price}, null,
                    PriceDropService.link(product), PriceDropService.wantsEmail(user, noEmail));
            store.saveNotice(user.getId(), product.id(), status, now);
            notified++;
        }
        return notified;
    }

    /** "Made to order" is neither: it can be ordered, but it is not back in stock. */
    static boolean isNews(StockStatus known, StockStatus now) {
        if (known == null) {
            return false;
        }
        return now == StockStatus.OUT_OF_STOCK ? known != StockStatus.OUT_OF_STOCK
                : now == StockStatus.IN_STOCK && known == StockStatus.OUT_OF_STOCK;
    }

    private static Instant today(Instant now) {
        return LocalDate.ofInstant(now, PriceDropJob.ZONE).atStartOfDay(PriceDropJob.ZONE).toInstant();
    }
}
