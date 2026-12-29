package az.jeparla.pricealert;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.auth.UserStatus;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.StockStatus;
import az.jeparla.product.dto.ProductSummaryDto;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.context.MessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "The discount ends today" (#360) for buyers who saved a product of the campaign or have it in the cart: one notice
 * per buyer and campaign, on its real last day. Nothing for a one-day campaign (its first day was told as "on discount
 * today"), a product whose price the campaign does not lower, one that is sold out, or one that is on discount again
 * tomorrow: none of these ends today.
 */
@Service
public class CampaignEndNotices {

    private final JdbcTemplate jdbc;
    private final PriceDropStore store;
    private final ProductCatalogService catalog;
    private final UserRepository users;
    private final PriceAlertSettingsRepository settings;
    private final NotificationService notifications;
    private final MessageSource messages;

    public CampaignEndNotices(JdbcTemplate jdbc, PriceDropStore store, ProductCatalogService catalog,
            UserRepository users, PriceAlertSettingsRepository settings, NotificationService notifications,
            MessageSource messages) {
        this.jdbc = jdbc;
        this.store = store;
        this.catalog = catalog;
        this.users = users;
        this.settings = settings;
        this.notifications = notifications;
        this.messages = messages;
    }

    /** Campaigns that end on {@code today} and nobody was told about. */
    @Transactional(readOnly = true)
    public List<Long> due(LocalDate today) {
        return jdbc.queryForList("""
                SELECT id FROM campaigns
                WHERE ends_on = ? AND starts_on < ends_on AND paused_at IS NULL AND end_told_at IS NULL
                ORDER BY id
                """, Long.class, today);
    }

    /** Tells the buyers about one campaign; how many were told, 0 when it was done before. */
    @Transactional
    public int send(long campaignId, LocalDate today, Instant now) {
        int marked = jdbc.update("""
                UPDATE campaigns SET end_told_at = ?
                WHERE id = ? AND ends_on = ? AND paused_at IS NULL AND end_told_at IS NULL
                """, Timestamp.from(now), campaignId, today);
        if (marked == 0) {
            return 0;
        }
        List<Long> productIds = jdbc.queryForList("""
                SELECT cp.product_id FROM campaign_products cp
                WHERE cp.campaign_id = ?
                  AND EXISTS (
                    SELECT 1 FROM product_variants v
                    WHERE v.product_id = cp.product_id AND v.deleted_at IS NULL AND v.campaign_id = cp.campaign_id
                      AND v.price < v.base_price)
                  AND NOT EXISTS (
                    SELECT 1 FROM campaign_products op JOIN campaigns o ON o.id = op.campaign_id
                    WHERE op.product_id = cp.product_id AND o.paused_at IS NULL
                      AND o.starts_on <= ? AND o.ends_on >= ?)
                ORDER BY cp.product_id
                """, Long.class, campaignId, today.plusDays(1), today.plusDays(1));
        Map<Long, List<ProductSummaryDto>> byBuyer = new LinkedHashMap<>();
        for (ProductSummaryDto product : catalog.byIds(productIds)) {
            if (product.stockStatus() != StockStatus.OUT_OF_STOCK) {
                store.watchers(product.id()).forEach(
                        watcher -> byBuyer.computeIfAbsent(watcher.userId(), id -> new ArrayList<>()).add(product));
            }
        }
        if (byBuyer.isEmpty()) {
            return 0;
        }
        Set<Long> noEmail = new HashSet<>(settings.findEmailDisabled(byBuyer.keySet()));
        int told = 0;
        for (User user : users.findAllById(byBuyer.keySet())) {
            if (user.getStatus() != UserStatus.ACTIVE) {
                continue;
            }
            List<ProductSummaryDto> products = byBuyer.get(user.getId());
            ProductSummaryDto first = products.getFirst();
            String price = PriceDropService.money(new BigDecimal(first.priceFrom().amount()),
                    first.priceFrom().currency());
            notifications.notify(user, NotificationKind.PRICE_DISCOUNT_ENDS,
                    locale -> new Object[] {PriceDropService.name(first.name(), locale), price, more(products.size() - 1, locale)},
                    null, PriceDropService.link(first), PriceDropService.wantsEmail(user, noEmail));
            told++;
        }
        return told;
    }

    /** The sentence about the buyer's other products of the campaign, or nothing. */
    private String more(int others, Locale locale) {
        return others == 0 ? ""
                : " " + messages.getMessage("notification.price_discount_ends.more", new Object[] {others}, locale);
    }
}
