package az.jeparla.pricealert;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.pricealert.dto.PriceAlertDto;
import az.jeparla.pricealert.dto.PriceAlertRequest;
import az.jeparla.pricealert.dto.PriceAlertSettingsDto;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.dto.ProductSummaryDto;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Price targets of the signed-in buyer (#359). The user is always the token's subject, never a parameter. Any
 * positive target is accepted, also one at or above today's price (the next job run then tells the buyer at once).
 */
@Service
@PreAuthorize("hasRole('USER')")
public class PriceAlertService {

    /** Most targets one account keeps. */
    public static final int MAX_ALERTS = 100;

    private final PriceAlertRepository alerts;
    private final PriceAlertSettingsRepository settings;
    private final ProductCatalogService catalog;

    public PriceAlertService(PriceAlertRepository alerts, PriceAlertSettingsRepository settings,
            ProductCatalogService catalog) {
        this.alerts = alerts;
        this.settings = settings;
        this.catalog = catalog;
    }

    /** The user's targets on listed products, newest first. */
    @Transactional(readOnly = true)
    public List<PriceAlertDto> list() {
        List<PriceAlert> rows = alerts.findByUserIdNewestFirst(CurrentUser.id());
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Long, ProductSummaryDto> listed = catalog.byIds(rows.stream().map(a -> a.getProduct().getId()).toList())
                .stream().collect(Collectors.toMap(ProductSummaryDto::id, Function.identity()));
        return rows.stream()
                .filter(a -> listed.containsKey(a.getProduct().getId()))
                .map(a -> new PriceAlertDto(listed.get(a.getProduct().getId()),
                        MoneyDto.of(a.getTargetAmount(), a.getTargetCurrency()), a.getCreatedAt(), a.getNotifiedAt()))
                .toList();
    }

    /**
     * Sets the target on a listed product (404 otherwise). Setting it again replaces the target and waits again.
     * 400 {@code priceAlerts.amount} for zero; 409 {@code priceAlerts.limit} over {@value #MAX_ALERTS} products.
     */
    @Transactional
    public void set(long productId, PriceAlertRequest request) {
        BigDecimal amount = new BigDecimal(request.amount());
        if (amount.signum() <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "priceAlerts.amount", "amount");
        }
        long userId = CurrentUser.id();
        catalog.requireListed(productId);
        if (!alerts.existsByUserIdAndProductId(userId, productId) && alerts.countByUserId(userId) >= MAX_ALERTS) {
            throw new ApiException(HttpStatus.CONFLICT, "priceAlerts.limit");
        }
        alerts.upsert(userId, productId, amount, request.currency());
    }

    /** Removes the target; unknown or absent ones are fine (idempotent). */
    @Transactional
    public void remove(long productId) {
        alerts.deleteByUserIdAndProductId(CurrentUser.id(), productId);
    }

    @Transactional(readOnly = true)
    public PriceAlertSettingsDto settings() {
        return settings.findByUserId(CurrentUser.id())
                .map(s -> new PriceAlertSettingsDto(s.isEmailEnabled(), s.isStoreNewsEnabled()))
                .orElse(new PriceAlertSettingsDto(true, true));
    }

    @Transactional
    public void updateSettings(PriceAlertSettingsDto request) {
        long userId = CurrentUser.id();
        settings.upsert(userId, request.emailEnabled());
        if (request.storeNewsEnabled() != null) {
            settings.upsertStoreNews(userId, request.storeNewsEnabled());
        }
    }
}
