package az.jeparla.pricealert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.auth.UserStatus;
import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.pricealert.StockNoticeStore.Change;
import az.jeparla.pricealert.StockNoticeStore.Watcher;
import az.jeparla.product.MaterialKind;
import az.jeparla.product.PricingMode;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.StockStatus;
import az.jeparla.product.dto.ProductSummaryDto;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** The rules of the stock notices without a database (#360): only real changes, once a day, nothing invented. */
class StockNoticeServiceTests {

    /** 14:00 in Baku. */
    private static final Instant NOW = Instant.parse("2026-12-13T10:00:00Z");
    private static final Instant HOUR_AGO = NOW.minus(Duration.ofHours(1));
    private static final Instant LAST_WEEK = NOW.minus(Duration.ofDays(7));
    private static final Instant YESTERDAY = NOW.minus(Duration.ofDays(1));
    private static final long PRODUCT = 7L;

    private final StockNoticeStore store = mock(StockNoticeStore.class);
    private final ProductCatalogService catalog = mock(ProductCatalogService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final PriceAlertSettingsRepository settings = mock(PriceAlertSettingsRepository.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final StockNoticeService service =
            new StockNoticeService(store, catalog, users, settings, notifications);

    @BeforeEach
    void oneChangedProduct() {
        when(store.changedProducts(NOW.minus(StockNoticeService.SETTLE), StockNoticeService.BATCH))
                .thenReturn(List.of(PRODUCT));
        User user = new User("u1@jeparla.test", null, "hash", "Alıcı");
        ReflectionTestUtils.setField(user, "id", 1L);
        user.setStatus(UserStatus.ACTIVE);
        user.setEmailVerified(true);
        when(users.findAllById(any())).thenReturn(List.of(user));
        when(settings.findEmailDisabled(any())).thenReturn(List.of());
    }

    private void listed(StockStatus stock) {
        when(catalog.byIds(any())).thenReturn(List.of(new ProductSummaryDto(PRODUCT, "uzuk-7",
                new LocalizedTextDto("Qızıl üzük", "Gold ring", "Кольцо"), 1L, null, MaterialKind.PRECIOUS, null, null,
                new MoneyDto("95.00", "AZN"), 70L, PricingMode.FIXED, 585, "2.000", List.of(), false, null, stock,
                "2026-12-01T00:00:00Z", null, false)));
    }

    private void change(StockStatus from, StockStatus to) {
        when(store.changes(List.of(PRODUCT))).thenReturn(List.of(new Change(5L, PRODUCT, 70L, from, HOUR_AGO)));
        when(store.variantStatuses(PRODUCT)).thenReturn(Map.of(70L, to));
        listed(to);
    }

    private void watcher(Instant addedAt, StockStatus told, Instant toldAt) {
        when(store.watchers(eq(PRODUCT), any())).thenReturn(List.of(new Watcher(1L, addedAt, told, toldAt, false)));
    }

    private void verifySent(NotificationKind kind) {
        verify(notifications).notify(any(User.class), eq(kind), any(), isNull(), eq("/products/uzuk-7"), eq(true));
    }

    private void verifyNothingSent() {
        verify(notifications, never()).notify(any(), any(), any(), any(), any(), anyBoolean());
        verify(store, never()).saveNotice(anyLong(), anyLong(), any(), any());
    }

    @Test
    void soldOutIsTold() {
        change(StockStatus.IN_STOCK, StockStatus.OUT_OF_STOCK);
        watcher(LAST_WEEK, null, null);

        assertThat(service.changeBatch(NOW).notified()).isOne();
        verifySent(NotificationKind.PRODUCT_OUT_OF_STOCK);
        verify(store).saveNotice(1L, PRODUCT, StockStatus.OUT_OF_STOCK, NOW);
        verify(store).deleteChanges(List.of(5L));
    }

    @Test
    void backInStockIsToldAlsoToABuyerWhoSavedItWhileItWasOut() {
        change(StockStatus.OUT_OF_STOCK, StockStatus.IN_STOCK);
        watcher(LAST_WEEK, null, null);

        assertThat(service.changeBatch(NOW).notified()).isOne();
        verifySent(NotificationKind.PRODUCT_BACK_IN_STOCK);
    }

    @Test
    void oneSizeOfSeveralSoldOutIsNoNews() {
        change(StockStatus.IN_STOCK, StockStatus.OUT_OF_STOCK);
        when(store.variantStatuses(PRODUCT)).thenReturn(
                Map.of(70L, StockStatus.OUT_OF_STOCK, 71L, StockStatus.IN_STOCK));
        listed(StockStatus.IN_STOCK);
        watcher(LAST_WEEK, null, null);

        assertThat(service.changeBatch(NOW).notified()).isZero();
        verifyNothingSent();
        verify(store).deleteChanges(List.of(5L));
    }

    @Test
    void whoAddedItAfterTheChangeSawIt() {
        change(StockStatus.IN_STOCK, StockStatus.OUT_OF_STOCK);
        watcher(NOW.minus(Duration.ofMinutes(30)), null, null);

        assertThat(service.changeBatch(NOW).notified()).isZero();
        verifyNothingSent();
    }

    @Test
    void aSecondChangeOnTheDayOfTheNoticeWaitsForTheNextDay() {
        change(StockStatus.OUT_OF_STOCK, StockStatus.IN_STOCK);
        watcher(LAST_WEEK, StockStatus.OUT_OF_STOCK, NOW.minus(Duration.ofHours(3)));

        assertThat(service.changeBatch(NOW).notified()).isZero();
        verifyNothingSent();
        verify(store).markPending(1L, PRODUCT, StockStatus.OUT_OF_STOCK, NOW);
    }

    @Test
    void afterAPriceNoticeTheStockWaitsForTheNextDay() {
        change(StockStatus.IN_STOCK, StockStatus.OUT_OF_STOCK);
        when(store.watchers(eq(PRODUCT), any())).thenReturn(List.of(new Watcher(1L, LAST_WEEK, null, null, true)));

        assertThat(service.changeBatch(NOW).notified()).isZero();
        verifyNothingSent();
        verify(store).markPending(1L, PRODUCT, StockStatus.IN_STOCK, NOW);
    }

    @Test
    void theNextDayTellsOnlyWhatIsStillNews() {
        when(store.pendingProducts(any(), eq(StockNoticeService.BATCH))).thenReturn(List.of(PRODUCT));
        listed(StockStatus.IN_STOCK);
        watcher(LAST_WEEK, StockStatus.OUT_OF_STOCK, YESTERDAY);
        assertThat(service.pendingBatch(NOW).notified()).isOne();
        verifySent(NotificationKind.PRODUCT_BACK_IN_STOCK);
        // Midnight in Baku.
        verify(store).clearPending(PRODUCT, Instant.parse("2026-12-12T20:00:00Z"));
    }

    @Test
    void theNextDayIsSilentWhenTheOldNoticeIsTrueAgain() {
        when(store.pendingProducts(any(), eq(StockNoticeService.BATCH))).thenReturn(List.of(PRODUCT));
        listed(StockStatus.OUT_OF_STOCK);
        watcher(LAST_WEEK, StockStatus.OUT_OF_STOCK, YESTERDAY);

        assertThat(service.pendingBatch(NOW).notified()).isZero();
        verifyNothingSent();
        verify(store).clearPending(eq(PRODUCT), any());
    }

    @Test
    void aHiddenProductIsSkippedAndLeavesTheQueue() {
        change(StockStatus.IN_STOCK, StockStatus.OUT_OF_STOCK);
        when(catalog.byIds(any())).thenReturn(List.of());

        assertThat(service.changeBatch(NOW).notified()).isZero();
        verify(store, never()).watchers(anyLong(), any());
        verify(store).deleteChanges(List.of(5L));
    }

    @Test
    void madeToOrderIsNeitherOutNorBack() {
        assertThat(StockNoticeService.isNews(StockStatus.IN_STOCK, StockStatus.MADE_TO_ORDER)).isFalse();
        assertThat(StockNoticeService.isNews(StockStatus.OUT_OF_STOCK, StockStatus.MADE_TO_ORDER)).isFalse();
        assertThat(StockNoticeService.isNews(StockStatus.MADE_TO_ORDER, StockStatus.IN_STOCK)).isFalse();
        assertThat(StockNoticeService.isNews(StockStatus.MADE_TO_ORDER, StockStatus.OUT_OF_STOCK)).isTrue();
        assertThat(StockNoticeService.isNews(null, StockStatus.OUT_OF_STOCK)).isFalse();
    }
}
