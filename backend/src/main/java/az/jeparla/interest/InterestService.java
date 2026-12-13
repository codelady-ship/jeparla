package az.jeparla.interest;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.common.dto.PageDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.storage.ImageUrls;
import az.jeparla.interest.dto.AdminInterestRowDto;
import az.jeparla.interest.dto.InterestProductDto;
import az.jeparla.interest.dto.InterestTotalsDto;
import az.jeparla.interest.dto.MerchantInterestDto;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The interest panel (#359). The window is the last {@code days} days, today included, in Asia/Baku (as the
 * merchant dashboard). The seller's store is found by the token's subject, never by an id from the request, so a
 * seller never sees another store. Counts only: no buyer is named.
 */
@Service
public class InterestService {

    static final ZoneId BAKU = ZoneId.of("Asia/Baku");
    static final int MAX_DAYS = 365;
    /** Products in the seller's panel. */
    static final int MAX_PRODUCTS = 100;
    static final int MAX_PAGE_SIZE = 100;

    private final InterestQueries queries;
    private final StoreRepository stores;
    private final ImageUrls imageUrls;
    private final Clock clock;

    public InterestService(InterestQueries queries, StoreRepository stores, ImageUrls imageUrls, Clock clock) {
        this.queries = queries;
        this.stores = stores;
        this.imageUrls = imageUrls;
        this.clock = clock;
    }

    /** The signed-in seller's store: 400 {@code interest.days} outside 1-365, 404 without a store. */
    @PreAuthorize("hasRole('MERCHANT')")
    @Transactional(readOnly = true)
    public MerchantInterestDto mine(int days) {
        Window window = window(days);
        Store store = stores.findByOwnerId(CurrentUser.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "merchant.no_store"));
        List<InterestQueries.Row> rows = queries.rows(window.since(), window.fromDay(), store.getId(), MAX_PRODUCTS,
                0);
        InterestTotalsDto totals = rows.isEmpty() ? new InterestTotalsDto(0, 0, 0, 0)
                : new InterestTotalsDto(rows.getFirst().totalFavorites(), rows.getFirst().totalCartAdds(),
                        rows.getFirst().totalContactClicks(), rows.getFirst().totalPriceAlerts());
        return new MerchantInterestDto(days, totals, rows.stream().map(row -> new InterestProductDto(row.productId(),
                row.slug(), LocalizedTextDto.of(row.name()), image(row), row.favorites(), row.cartAdds(),
                row.contactClicks(), row.priceAlerts(), row.lastActivityAt())).toList());
    }

    /**
     * Every store, or one with {@code storeId}, most interest first. 400 {@code interest.days} outside 1-365, 400
     * {@code admin.page} for a negative page or a size outside 1-100.
     */
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional(readOnly = true)
    public PageDto<AdminInterestRowDto> all(int days, Long storeId, int page, int size) {
        Window window = window(days);
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.page");
        }
        List<InterestQueries.Row> rows = queries.rows(window.since(), window.fromDay(), storeId, size,
                (long) page * size);
        long total = rows.isEmpty() ? (page == 0 ? 0 : queries.count(window.since(), window.fromDay(), storeId))
                : rows.getFirst().totalRows();
        List<AdminInterestRowDto> content = rows.stream().map(row -> new AdminInterestRowDto(
                new AdminInterestRowDto.StoreRef(row.storeId(), row.storeName(), row.storeSlug()), row.productId(),
                row.slug(), LocalizedTextDto.of(row.name()), image(row), row.favorites(), row.cartAdds(),
                row.contactClicks(), row.priceAlerts(), row.lastActivityAt())).toList();
        return new PageDto<>(content, page, size, total, (int) ((total + size - 1) / size));
    }

    private String image(InterestQueries.Row row) {
        return row.imageKey() == null ? null : imageUrls.url(row.imageKey());
    }

    private Window window(int days) {
        if (days < 1 || days > MAX_DAYS) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "interest.days", "days");
        }
        LocalDate fromDay = LocalDate.now(clock.withZone(BAKU)).minusDays(days - 1L);
        return new Window(fromDay, fromDay.atStartOfDay(BAKU).toInstant());
    }

    private record Window(LocalDate fromDay, Instant since) {
    }
}
