package az.jeparla.pricealert;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.auth.UserStatus;
import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.pricealert.PriceDropStore.HistoryRow;
import az.jeparla.pricealert.PriceDropStore.Notice;
import az.jeparla.pricealert.PriceDropStore.PendingAlert;
import az.jeparla.pricealert.PriceDropStore.Watcher;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.StockStatus;
import az.jeparla.product.dto.ProductSummaryDto;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/**
 * One batch of the price-drop job (#359); {@link PriceDropJob} runs the batches, each in its own transaction, so a
 * batch's notifications and its watermark commit together and a restart sends nothing twice.
 *
 * <ul>
 *   <li><b>Price dropped</b>: for every product with a lower price in the new {@code price_history} rows, the buyers
 *       who saved it or have it in the cart are told when today's cheapest listed price is below the lowest price
 *       they are known to have seen: the price saved with their row or the price of their last notice. Without
 *       either, the previous price of the variant that is now the cheapest stands in, when it dropped in this
 *       batch. At most one notice per buyer and product on a day in Baku (stock notices count), and none on the day the buyer's
 *       target on it was reached. When a running campaign lowered the price below the lowest one of the last 30
 *       days, the same notice says "on discount today" (#360).</li>
 *   <li><b>Target reached</b>: every waiting target at or above today's cheapest listed price (same currency) is
 *       notified once and marked; setting the target again makes it wait again.</li>
 * </ul>
 *
 * In-app always; email only to a confirmed address and unless the buyer turned price emails off. Hidden products
 * and blocked accounts get nothing.
 */
@Service
public class PriceDropService {

    /**
     * History rows younger than this wait for the next run: ids are taken when a row is written, not when its
     * transaction commits, so a row written in a longer transaction may get a lower id than one already visible.
     */
    static final Duration SETTLE = Duration.ofMinutes(5);

    /** An "old price" is the lowest real price of this time (#360). */
    static final Duration OLD_PRICE_WINDOW = Duration.ofDays(30);

    /** Rows of one batch. */
    static final int BATCH = 500;

    /** What one batch did. */
    public record BatchResult(int rows, int notified, boolean more, long lastId) {
    }

    private final PriceDropStore store;
    private final ProductCatalogService catalog;
    private final UserRepository users;
    private final PriceAlertSettingsRepository settings;
    private final NotificationService notifications;

    public PriceDropService(PriceDropStore store, ProductCatalogService catalog, UserRepository users,
            PriceAlertSettingsRepository settings, NotificationService notifications) {
        this.store = store;
        this.catalog = catalog;
        this.users = users;
        this.settings = settings;
        this.notifications = notifications;
    }

    /**
     * Handles the next history rows after the watermark that are older than {@link #SETTLE}, notifies, and moves
     * the watermark past them. Call inside a transaction.
     */
    public BatchResult dropBatch(Instant now) {
        long watermark = store.lockWatermark();
        List<HistoryRow> rows = store.historyAfter(watermark, BATCH);
        Instant cutoff = now.minus(SETTLE);
        List<HistoryRow> settled = new ArrayList<>();
        for (HistoryRow row : rows) {
            if (row.createdAt().isAfter(cutoff)) {
                break;
            }
            settled.add(row);
        }
        if (settled.isEmpty()) {
            return new BatchResult(0, 0, false, watermark);
        }
        // Per product with a drop: the previous price of each variant before its first drop of the batch.
        Map<Long, Map<Long, BigDecimal>> dropped = new LinkedHashMap<>();
        for (HistoryRow row : settled) {
            if (row.isDrop()) {
                dropped.computeIfAbsent(row.productId(), id -> new LinkedHashMap<>())
                        .putIfAbsent(row.variantId(), row.previousPrice());
            }
        }
        int notified = 0;
        if (!dropped.isEmpty()) {
            Map<Long, ProductSummaryDto> listed = listed(dropped.keySet());
            for (Map.Entry<Long, Map<Long, BigDecimal>> entry : dropped.entrySet()) {
                ProductSummaryDto product = listed.get(entry.getKey());
                if (product != null) {
                    notified += notifyDrop(product, entry.getValue(), now);
                }
            }
        }
        long lastId = settled.getLast().id();
        store.moveWatermark(lastId, now);
        boolean more = settled.size() == rows.size() && rows.size() == BATCH;
        return new BatchResult(settled.size(), notified, more, lastId);
    }

    private int notifyDrop(ProductSummaryDto product, Map<Long, BigDecimal> previousByVariant, Instant now) {
        BigDecimal current = new BigDecimal(product.priceFrom().amount());
        String currency = product.priceFrom().currency();
        BigDecimal fallback = previousByVariant.get(product.defaultVariantId());
        Map<Long, Notice> notices = store.notices(product.id());
        // By the day, not 24 hours: a run a moment earlier than yesterday's must not skip today's notice (#381).
        Instant today = LocalDate.ofInstant(now, PriceDropJob.ZONE).atStartOfDay(PriceDropJob.ZONE).toInstant();
        Set<Long> targetReached = store.targetReachedSince(product.id(), today);
        Set<Long> stockToday = store.stockNoticeSince(product.id(), today);
        Map<Long, BigDecimal> toNotify = new LinkedHashMap<>();
        for (Watcher watcher : store.watchers(product.id())) {
            Notice notice = notices.get(watcher.userId());
            if (notice != null && !notice.notifiedAt().isBefore(today) || stockToday.contains(watcher.userId())) {
                continue;
            }
            BigDecimal seen = lowestSeen(watcher, notice, currency, fallback);
            if (seen == null || current.compareTo(seen) >= 0) {
                continue;
            }
            if (targetReached.contains(watcher.userId())) {
                // Just told that the target was reached: remember the price instead of a second notice.
                store.saveNotice(watcher.userId(), product.id(), current, currency, now);
                continue;
            }
            toNotify.put(watcher.userId(), seen);
        }
        if (toNotify.isEmpty()) {
            return 0;
        }
        Optional<BigDecimal> lowest = discountedFrom(product, current, now);
        Set<Long> noEmail = emailDisabled(toNotify.keySet());
        int notified = 0;
        for (User user : users.findAllById(toNotify.keySet())) {
            if (user.getStatus() != UserStatus.ACTIVE) {
                continue;
            }
            String nowPrice = money(current, currency);
            if (lowest.isPresent()) {
                String before = money(lowest.get(), currency);
                notifications.notify(user, NotificationKind.PRICE_DISCOUNT_TODAY,
                        locale -> new Object[] {name(product.name(), locale), nowPrice, before}, null, link(product),
                        wantsEmail(user, noEmail));
            } else {
                String was = money(toNotify.get(user.getId()), currency);
                notifications.notify(user, NotificationKind.PRICE_DROPPED,
                        locale -> new Object[] {name(product.name(), locale), was, nowPrice}, null, link(product),
                        wantsEmail(user, noEmail));
            }
            store.saveNotice(user.getId(), product.id(), current, currency, now);
            notified++;
        }
        return notified;
    }

    /**
     * The lowest price of the last {@link #OLD_PRICE_WINDOW} when today's price is a real discount: a running
     * campaign made it lower than that. Otherwise (no campaign, the price was this low before, or nothing to buy) it
     * is an ordinary price drop.
     */
    private Optional<BigDecimal> discountedFrom(ProductSummaryDto product, BigDecimal current, Instant now) {
        if (product.stockStatus() == StockStatus.OUT_OF_STOCK) {
            return Optional.empty();
        }
        return store.lowestBeforeDiscount(product.defaultVariantId(), now.minus(OLD_PRICE_WINDOW))
                .filter(lowest -> current.compareTo(lowest) < 0);
    }

    /**
     * The lowest price the buyer is known to have seen, in {@code currency}: the saved price and the last notice;
     * the fallback only when neither is known.
     */
    static BigDecimal lowestSeen(Watcher watcher, Notice notice, String currency, BigDecimal fallback) {
        BigDecimal seen = null;
        if (watcher.savedPrice() != null && currency.equals(watcher.savedCurrency())) {
            seen = watcher.savedPrice();
        }
        if (notice != null && currency.equals(notice.currency())
                && (seen == null || notice.price().compareTo(seen) < 0)) {
            seen = notice.price();
        }
        boolean known = watcher.savedPrice() != null || notice != null;
        return seen != null || known ? seen : fallback;
    }

    /**
     * Notifies the waiting targets after id {@code afterId} that today's cheapest listed price reached, and marks
     * them. Call inside a transaction.
     */
    public BatchResult targetBatch(long afterId, Instant now) {
        List<PendingAlert> pending = store.pendingAlerts(afterId, BATCH);
        if (pending.isEmpty()) {
            return new BatchResult(0, 0, false, afterId);
        }
        Map<Long, ProductSummaryDto> listed = listed(pending.stream().map(PendingAlert::productId)
                .collect(Collectors.toCollection(HashSet::new)));
        List<PendingAlert> reached = pending.stream().filter(alert -> {
            ProductSummaryDto product = listed.get(alert.productId());
            return product != null && product.priceFrom().currency().equals(alert.targetCurrency())
                    && new BigDecimal(product.priceFrom().amount()).compareTo(alert.targetAmount()) <= 0;
        }).toList();
        int notified = 0;
        if (!reached.isEmpty()) {
            Set<Long> userIds = reached.stream().map(PendingAlert::userId).collect(Collectors.toSet());
            Map<Long, User> active = new LinkedHashMap<>();
            for (User user : users.findAllById(userIds)) {
                if (user.getStatus() == UserStatus.ACTIVE) {
                    active.put(user.getId(), user);
                }
            }
            Set<Long> noEmail = emailDisabled(active.keySet());
            for (PendingAlert alert : reached) {
                User user = active.get(alert.userId());
                if (user == null || !store.markNotified(alert, now)) {
                    continue;
                }
                ProductSummaryDto product = listed.get(alert.productId());
                String target = money(alert.targetAmount(), alert.targetCurrency());
                String price = money(new BigDecimal(product.priceFrom().amount()), product.priceFrom().currency());
                notifications.notify(user, NotificationKind.PRICE_TARGET_REACHED,
                        locale -> new Object[] {name(product.name(), locale), target, price}, null, link(product),
                        wantsEmail(user, noEmail));
                notified++;
            }
        }
        return new BatchResult(pending.size(), notified, pending.size() == BATCH, pending.getLast().id());
    }

    private Map<Long, ProductSummaryDto> listed(Set<Long> productIds) {
        return catalog.byIds(new ArrayList<>(productIds)).stream()
                .collect(Collectors.toMap(ProductSummaryDto::id, Function.identity()));
    }

    /**
     * Price emails go only to a confirmed address the buyer did not turn off. The buyer sets the targets and so
     * decides how many of these emails are sent; to an unconfirmed address (anyone can sign up with someone else's)
     * that would let a stranger fill that inbox. In-app notifications are made either way.
     */
    static boolean wantsEmail(User user, Set<Long> emailDisabled) {
        return user.isEmailVerified() && !emailDisabled.contains(user.getId());
    }

    private Set<Long> emailDisabled(Set<Long> userIds) {
        return userIds.isEmpty() ? Set.of() : new HashSet<>(settings.findEmailDisabled(userIds));
    }

    /** Locale-free path of the product page, as the other notification links. */
    static String link(ProductSummaryDto product) {
        return "/products/" + product.slug();
    }

    static String name(LocalizedTextDto name, Locale locale) {
        String text = switch (locale.getLanguage()) {
            case "en" -> name.en();
            case "ru" -> name.ru();
            default -> name.az();
        };
        return text == null || text.isBlank() ? name.az() : text;
    }

    /** "95 ₼", "95.50 ₼"; other currencies with their code. */
    static String money(BigDecimal amount, String currency) {
        BigDecimal value = amount.setScale(2, RoundingMode.HALF_UP);
        String number = value.stripTrailingZeros().scale() <= 0 ? value.setScale(0, RoundingMode.UNNECESSARY)
                .toPlainString() : value.toPlainString();
        return number + " " + ("AZN".equals(currency) ? "₼" : currency);
    }
}
