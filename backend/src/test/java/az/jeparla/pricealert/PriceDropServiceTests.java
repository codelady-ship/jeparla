package az.jeparla.pricealert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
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
import az.jeparla.pricealert.PriceDropStore.HistoryRow;
import az.jeparla.pricealert.PriceDropStore.Notice;
import az.jeparla.pricealert.PriceDropStore.PendingAlert;
import az.jeparla.pricealert.PriceDropStore.Watcher;
import az.jeparla.product.MaterialKind;
import az.jeparla.product.PricingMode;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.StockStatus;
import az.jeparla.product.dto.ProductSummaryDto;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * The price-drop job's rules without a database (#359): the watermark only passes settled rows, a drop is told only
 * below the price the buyer saw, at most once a day, a reached target once, email only when the buyer wants it.
 */
class PriceDropServiceTests {

    private static final Instant NOW = Instant.parse("2026-12-13T10:00:00Z");
    private static final long PRODUCT = 7L;
    private static final long VARIANT = 70L;

    private final PriceDropStore store = mock(PriceDropStore.class);
    private final ProductCatalogService catalog = mock(ProductCatalogService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final PriceAlertSettingsRepository settings = mock(PriceAlertSettingsRepository.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final PriceDropService service = new PriceDropService(store, catalog, users, settings, notifications);

    @BeforeEach
    void defaults() {
        when(store.lockWatermark()).thenReturn(100L);
        when(store.notices(anyLong())).thenReturn(Map.of());
        when(settings.findEmailDisabled(any())).thenReturn(List.of());
    }

    private static ProductSummaryDto product(String price) {
        return new ProductSummaryDto(PRODUCT, "uzuk-7", new LocalizedTextDto("Qızıl üzük", "Gold ring", "Кольцо"), 1L,
                null, MaterialKind.PRECIOUS, null, null, new MoneyDto(price, "AZN"), VARIANT, PricingMode.FIXED, 585,
                "2.000", List.of(), false, null, StockStatus.IN_STOCK, "2026-12-01T00:00:00Z", null);
    }

    private static User user(long id, UserStatus status) {
        User user = new User("u" + id + "@jeparla.test", null, "hash", "Alıcı");
        ReflectionTestUtils.setField(user, "id", id);
        user.setStatus(status);
        user.setEmailVerified(true);
        return user;
    }

    private static HistoryRow drop(long id, String from, String to, Instant at) {
        return new HistoryRow(id, PRODUCT, VARIANT, new BigDecimal(to), new BigDecimal(from), "AZN", at);
    }

    private void listed(String price) {
        when(catalog.byIds(any())).thenReturn(List.of(product(price)));
    }

    @SuppressWarnings("unchecked")
    private Object[] bodyArgs(NotificationKind kind, Locale locale) {
        ArgumentCaptor<Function<Locale, Object[]>> args = ArgumentCaptor.forClass(Function.class);
        verify(notifications).notify(any(User.class), eq(kind), args.capture(), isNull(), eq("/products/uzuk-7"),
                anyBoolean());
        return args.getValue().apply(locale);
    }

    @Test
    void aDropBelowTheSavedPriceIsToldAndTheWatermarkMoves() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "95.00", NOW.minus(Duration.ofHours(1)))));
        listed("95.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("100.00"), "AZN")));
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE)));

        PriceDropService.BatchResult result = service.dropBatch(NOW);

        assertThat(result.rows()).isOne();
        assertThat(result.notified()).isOne();
        assertThat(result.more()).isFalse();
        assertThat(bodyArgs(NotificationKind.PRICE_DROPPED, Locale.forLanguageTag("az")))
                .containsExactly("Qızıl üzük", "100 ₼", "95 ₼");
        verify(notifications).notify(any(User.class), eq(NotificationKind.PRICE_DROPPED), any(), isNull(),
                anyString(), eq(true));
        verify(store).saveNotice(1L, PRODUCT, new BigDecimal("95.00"), "AZN", NOW);
        verify(store).moveWatermark(101L, NOW);
    }

    @Test
    void noPriceNoticeOnTheDayOfAStockNotice() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "95.00", NOW.minus(Duration.ofHours(1)))));
        listed("95.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("100.00"), "AZN")));
        when(store.stockNoticeSince(eq(PRODUCT), any())).thenReturn(Set.of(1L));

        assertThat(service.dropBatch(NOW).notified()).isZero();
        verify(store, never()).saveNotice(anyLong(), anyLong(), any(), any(), any());
        // It is told on the next day instead (#428).
        verify(store).saveWaitingDrop(1L, PRODUCT, new BigDecimal("100.00"), "AZN", NOW);
    }

    @Test
    void aCampaignBelowTheLowestPriceOfThirtyDaysIsADiscountToday() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "97.00", "95.00", NOW.minus(Duration.ofHours(1)))));
        listed("95.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("120.00"), "AZN")));
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE)));
        when(store.lowestBeforeDiscount(VARIANT, NOW.minus(Duration.ofDays(30))))
                .thenReturn(Optional.of(new BigDecimal("97.00")));

        assertThat(service.dropBatch(NOW).notified()).isOne();
        // The real lowest price of 30 days, not the 120 the buyer once saw.
        assertThat(bodyArgs(NotificationKind.PRICE_DISCOUNT_TODAY, Locale.ENGLISH))
                .containsExactly("Gold ring", "95 ₼", "97 ₼");
        verify(store).saveNotice(1L, PRODUCT, new BigDecimal("95.00"), "AZN", NOW);
    }

    @Test
    void aCampaignPriceThatWasThisLowBeforeIsOnlyAPriceDrop() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "130.00", "95.00", NOW.minus(Duration.ofHours(1)))));
        listed("95.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("120.00"), "AZN")));
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE)));
        // Raised from 95 to 130 and "discounted" back to 95: no discount.
        when(store.lowestBeforeDiscount(eq(VARIANT), any())).thenReturn(Optional.of(new BigDecimal("95.00")));

        assertThat(service.dropBatch(NOW).notified()).isOne();
        verify(notifications, never()).notify(any(), eq(NotificationKind.PRICE_DISCOUNT_TODAY), any(), any(), any(),
                anyBoolean());
        assertThat(bodyArgs(NotificationKind.PRICE_DROPPED, Locale.ENGLISH))
                .containsExactly("Gold ring", "120 ₼", "95 ₼");
    }

    @Test
    void noNoticeWhenTheBuyerNeverSawAHigherPrice() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "120.00", "95.00", NOW.minus(Duration.ofHours(1)))));
        listed("95.00");
        // Saved at 90: the drop from 120 is not a drop for this buyer.
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("90.00"), "AZN")));

        assertThat(service.dropBatch(NOW).notified()).isZero();
        verify(notifications, never()).notify(any(), any(), any(), any(), any(), anyBoolean());
        verify(store).moveWatermark(101L, NOW);
    }

    @Test
    void rowsYoungerThanTheSettleTimeWaitForTheNextRun() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "99.00", NOW.minus(Duration.ofHours(1))),
                drop(102, "99.00", "90.00", NOW.minus(Duration.ofMinutes(1))),
                drop(103, "90.00", "80.00", NOW.minus(Duration.ofHours(1)))));
        listed("99.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of());

        assertThat(service.dropBatch(NOW).rows()).isOne();
        verify(store).moveWatermark(101L, NOW);

        PriceDropServiceTests other = new PriceDropServiceTests();
        other.defaults();
        when(other.store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "99.00", NOW.minus(Duration.ofMinutes(2)))));
        assertThat(other.service.dropBatch(NOW).rows()).isZero();
        verify(other.store, never()).moveWatermark(anyLong(), any());
    }

    @Test
    void atMostOneDropNoticeADayAndNeverForAPriceAlreadyTold() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "95.00", "90.00", NOW.minus(Duration.ofHours(1)))));
        listed("90.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(
                new Watcher(1L, new BigDecimal("100.00"), "AZN"),
                new Watcher(2L, new BigDecimal("100.00"), "AZN"),
                new Watcher(3L, new BigDecimal("100.00"), "AZN")));
        when(store.notices(PRODUCT)).thenReturn(Map.of(
                // Told 2 hours ago: not again today.
                1L, new Notice(new BigDecimal("95.00"), "AZN", NOW.minus(Duration.ofHours(2))),
                // Told 2 days ago about 90: nothing new at 90.
                2L, new Notice(new BigDecimal("90.00"), "AZN", NOW.minus(Duration.ofDays(2))),
                // Told 2 days ago about 95: 90 is news, from 95.
                3L, new Notice(new BigDecimal("95.00"), "AZN", NOW.minus(Duration.ofDays(2)))));
        when(users.findAllById(any())).thenReturn(List.of(user(3L, UserStatus.ACTIVE)));

        assertThat(service.dropBatch(NOW).notified()).isOne();
        verify(users).findAllById(Set.of(3L));
        assertThat(bodyArgs(NotificationKind.PRICE_DROPPED, Locale.ENGLISH))
                .containsExactly("Gold ring", "95 ₼", "90 ₼");
    }

    @Test
    void theDayCountsNotTwentyFourHours() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "95.00", "90.00", NOW.minus(Duration.ofHours(1)))));
        listed("90.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(
                new Watcher(1L, new BigDecimal("100.00"), "AZN"),
                new Watcher(2L, new BigDecimal("100.00"), "AZN")));
        // NOW is 14:00 in Baku: midnight there is 14 hours ago.
        Instant midnight = NOW.minus(Duration.ofHours(14));
        when(store.notices(PRODUCT)).thenReturn(Map.of(
                1L, new Notice(new BigDecimal("95.00"), "AZN", midnight.minusMillis(1)),
                2L, new Notice(new BigDecimal("95.00"), "AZN", midnight)));
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE)));

        assertThat(service.dropBatch(NOW).notified()).isOne();
        verify(users).findAllById(Set.of(1L));
    }

    @Test
    void theNightIsQuietInBaku() {
        // Baku is UTC+4.
        assertThat(PriceDropJob.isQuiet(Instant.parse("2026-12-13T17:59:59Z"))).isFalse();
        assertThat(PriceDropJob.isQuiet(Instant.parse("2026-12-13T18:00:00Z"))).isTrue();
        assertThat(PriceDropJob.isQuiet(Instant.parse("2026-12-13T20:25:00Z"))).isTrue();
        assertThat(PriceDropJob.isQuiet(Instant.parse("2026-12-14T04:59:59Z"))).isTrue();
        assertThat(PriceDropJob.isQuiet(Instant.parse("2026-12-14T05:00:00Z"))).isFalse();
    }

    @Test
    void emailOnlyWhenTheBuyerWantsItAndBlockedAccountsGetNothing() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "80.50", NOW.minus(Duration.ofHours(1)))));
        listed("80.50");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("100.00"), "AZN"),
                new Watcher(2L, new BigDecimal("100.00"), "AZN")));
        when(settings.findEmailDisabled(any())).thenReturn(List.of(1L));
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE),
                user(2L, UserStatus.BLOCKED)));

        assertThat(service.dropBatch(NOW).notified()).isOne();
        verify(notifications).notify(any(User.class), eq(NotificationKind.PRICE_DROPPED), any(), isNull(),
                anyString(), eq(false));
        verify(store, never()).saveNotice(eq(2L), anyLong(), any(), any(), any());
        assertThat(bodyArgs(NotificationKind.PRICE_DROPPED, Locale.forLanguageTag("ru"))[2]).isEqualTo("80.50 ₼");
    }

    @Test
    void anUnconfirmedAddressGetsNoPriceEmailOnlyTheInAppNotice() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "90.00", NOW.minus(Duration.ofHours(1)))));
        listed("90.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("100.00"), "AZN")));
        User unconfirmed = user(1L, UserStatus.ACTIVE);
        unconfirmed.setEmailVerified(false);
        when(users.findAllById(any())).thenReturn(List.of(unconfirmed));

        assertThat(service.dropBatch(NOW).notified()).isOne();
        verify(notifications).notify(any(User.class), eq(NotificationKind.PRICE_DROPPED), any(), isNull(),
                anyString(), eq(false));

        PriceDropServiceTests other = new PriceDropServiceTests();
        other.defaults();
        PendingAlert alert = new PendingAlert(5L, 1L, PRODUCT, new BigDecimal("120.00"), "AZN");
        when(other.store.pendingAlerts(0L, PriceDropService.BATCH)).thenReturn(List.of(alert));
        other.listed("90.00");
        when(other.users.findAllById(any())).thenReturn(List.of(unconfirmed));
        when(other.store.markNotified(alert, NOW)).thenReturn(true);

        assertThat(other.service.targetBatch(0L, NOW).notified()).isOne();
        verify(other.notifications).notify(any(User.class), eq(NotificationKind.PRICE_TARGET_REACHED), any(),
                isNull(), anyString(), eq(false));
    }

    /** The target's notice left its price: the same fall is no news. */
    @Test
    void noDropNoticeRightAfterTheTargetWasReached() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "90.00", NOW.minus(Duration.ofHours(1)))));
        listed("90.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("100.00"), "AZN")));
        when(store.notices(PRODUCT)).thenReturn(Map.of(1L, new Notice(new BigDecimal("90.00"), "AZN", NOW)));

        assertThat(service.dropBatch(NOW).notified()).isZero();
        verify(notifications, never()).notify(any(), any(), any(), any(), any(), anyBoolean());
        verify(store, never()).saveWaitingDrop(anyLong(), anyLong(), any(), any(), any());
    }

    /** Told in the morning, by a drop or by the target (which leaves the same notice): the rest is for tomorrow. */
    @Test
    void aFurtherDropOnTheDayOfANoticeWaitsForTomorrow() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "90.00", "85.00", NOW.minus(Duration.ofHours(1)))));
        listed("85.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, new BigDecimal("100.00"), "AZN")));
        when(store.notices(PRODUCT)).thenReturn(Map.of(
                1L, new Notice(new BigDecimal("90.00"), "AZN", NOW.minus(Duration.ofHours(3)))));

        assertThat(service.dropBatch(NOW).notified()).isZero();
        verify(store).saveWaitingDrop(1L, PRODUCT, new BigDecimal("90.00"), "AZN", NOW);
        verify(store, never()).saveNotice(anyLong(), anyLong(), any(), any(), any());
    }

    @Test
    void withoutASavedPriceThePreviousPriceOfTheCheapestVariantStandsIn() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "90.00", NOW.minus(Duration.ofHours(1)))));
        listed("90.00");
        when(store.watchers(PRODUCT)).thenReturn(List.of(new Watcher(1L, null, null)));
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE)));

        assertThat(service.dropBatch(NOW).notified()).isOne();
        assertThat(bodyArgs(NotificationKind.PRICE_DROPPED, Locale.ENGLISH)[1]).isEqualTo("100 ₼");
    }

    @Test
    void hiddenProductsAreSkippedButTheWatermarkMoves() {
        when(store.historyAfter(100L, PriceDropService.BATCH)).thenReturn(List.of(
                drop(101, "100.00", "90.00", NOW.minus(Duration.ofHours(1)))));
        when(catalog.byIds(any())).thenReturn(List.of());

        assertThat(service.dropBatch(NOW).notified()).isZero();
        verify(store, never()).watchers(anyLong());
        verify(store).moveWatermark(101L, NOW);
    }

    @Test
    void aReachedTargetIsToldOnceAndMarked() {
        PendingAlert reached = new PendingAlert(5L, 1L, PRODUCT, new BigDecimal("120.00"), "AZN");
        PendingAlert waiting = new PendingAlert(6L, 2L, PRODUCT, new BigDecimal("100.00"), "AZN");
        PendingAlert changed = new PendingAlert(7L, 3L, PRODUCT, new BigDecimal("130.00"), "AZN");
        when(store.pendingAlerts(0L, PriceDropService.BATCH)).thenReturn(List.of(reached, waiting, changed));
        listed("110.00");
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE), user(3L, UserStatus.ACTIVE)));
        when(store.markNotified(reached, NOW)).thenReturn(true);
        // The buyer changed this target meanwhile: it waits with the new one, no notice.
        when(store.markNotified(changed, NOW)).thenReturn(false);

        PriceDropService.BatchResult result = service.targetBatch(0L, NOW);

        assertThat(result.notified()).isOne();
        assertThat(result.lastId()).isEqualTo(7L);
        assertThat(result.more()).isFalse();
        verify(store, never()).markNotified(eq(waiting), any());
        assertThat(bodyArgs(NotificationKind.PRICE_TARGET_REACHED, Locale.forLanguageTag("az")))
                .containsExactly("Qızıl üzük", "120 ₼", "110 ₼");
        verify(store).saveNotice(1L, PRODUCT, new BigDecimal("110.00"), "AZN", NOW);
        verify(store, never()).saveNotice(eq(3L), anyLong(), any(), any(), any());
    }

    @Test
    void aTargetInAnotherCurrencyOrOnAHiddenProductWaits() {
        PendingAlert usd = new PendingAlert(5L, 1L, PRODUCT, new BigDecimal("500.00"), "USD");
        PendingAlert hidden = new PendingAlert(6L, 1L, 999L, new BigDecimal("500.00"), "AZN");
        when(store.pendingAlerts(0L, PriceDropService.BATCH)).thenReturn(List.of(usd, hidden));
        listed("110.00");

        assertThat(service.targetBatch(0L, NOW).notified()).isZero();
        verify(store, never()).markNotified(any(), any());
        verify(notifications, never()).notify(any(), any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void moneyIsShortAndInTheManatSign() {
        assertThat(PriceDropService.money(new BigDecimal("100.00"), "AZN")).isEqualTo("100 ₼");
        assertThat(PriceDropService.money(new BigDecimal("95.5"), "AZN")).isEqualTo("95.50 ₼");
        assertThat(PriceDropService.money(new BigDecimal("1200"), "USD")).isEqualTo("1200 USD");
    }
}
