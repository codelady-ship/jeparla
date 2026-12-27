package az.jeparla.pricealert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.auth.UserStatus;
import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.product.MaterialKind;
import az.jeparla.product.PricingMode;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.ProductFirstPublished;
import az.jeparla.product.StockStatus;
import az.jeparla.product.dto.ProductSummaryDto;
import az.jeparla.store.dto.StoreRefDto;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;
import net.javacrumbs.shedlock.core.LockingTaskExecutor;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Store news (#365) without a database: fans of the store hear about a new product once a day, by email only when
 * they want it and confirmed the address, never when inactive; an unlisted product tells nobody.
 */
class StoreNewsNotifierTests {

    private static final Instant NOW = Instant.parse("2026-12-13T10:00:00Z");
    private static final long STORE = 5L;
    private static final long PRODUCT = 9L;

    private final StoreNewsStore store = mock(StoreNewsStore.class);
    private final ProductCatalogService catalog = mock(ProductCatalogService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final PriceAlertSettingsRepository settings = mock(PriceAlertSettingsRepository.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final StoreNewsNotifier notifier = new StoreNewsNotifier(store, catalog, users, settings, notifications,
            mock(PlatformTransactionManager.class), Clock.fixed(NOW, ZoneOffset.UTC));

    private StoreNewsNotifier notifierAt(String instant) {
        return new StoreNewsNotifier(store, catalog, users, settings, notifications,
                mock(PlatformTransactionManager.class), Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
    }

    /** One buyer to tell and the product in the queue. */
    private void oneFanAndAQueuedProduct() {
        when(catalog.byIds(List.of(PRODUCT))).thenReturn(List.of(product()));
        when(store.dequeue(PRODUCT)).thenReturn(true);
        when(store.fans(eq(STORE), eq(PRODUCT), any())).thenReturn(List.of(1L));
        when(settings.findEmailDisabled(any())).thenReturn(List.of());
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE, true)));
        when(store.claim(anyLong(), anyLong(), any(), any())).thenReturn(true);
    }

    private void verifyTold(int times) {
        verify(notifications, times(times)).notify(any(), eq(NotificationKind.STORE_NEW_PRODUCT), any(), any(), any(),
                anyBoolean());
    }

    private static ProductSummaryDto product() {
        return new ProductSummaryDto(PRODUCT, "yeni-uzuk-9", new LocalizedTextDto("Yeni üzük", "New ring", "Кольцо"),
                1L, new StoreRefDto(STORE, "ayzer", "Ayzer", "Bakı", null), MaterialKind.PRECIOUS, null, null,
                new MoneyDto("120.00", "AZN"), 90L, PricingMode.FIXED, 585, "2.000", List.of(), false, null,
                StockStatus.IN_STOCK, "2026-12-13T09:00:00Z", null, false);
    }

    private static User user(long id, UserStatus status, boolean verified) {
        User user = new User("u" + id + "@jeparla.test", null, "hash", "Alıcı");
        ReflectionTestUtils.setField(user, "id", id);
        user.setStatus(status);
        user.setEmailVerified(verified);
        return user;
    }

    @Test
    void fansAreToldOnceWithALinkToTheStore() {
        when(catalog.byIds(List.of(PRODUCT))).thenReturn(List.of(product()));
        Instant since = NOW.minus(StoreNewsNotifier.DEDUPE);
        when(store.fans(STORE, PRODUCT, since)).thenReturn(List.of(1L, 2L, 3L, 4L));
        when(settings.findEmailDisabled(any())).thenReturn(List.of(2L));
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE, true),
                user(2L, UserStatus.ACTIVE, true), user(3L, UserStatus.BLOCKED, true),
                user(4L, UserStatus.ACTIVE, false)));
        when(store.claim(anyLong(), eq(STORE), eq(NOW), eq(since))).thenReturn(true);

        assertThat(notifier.notifyFans(PRODUCT, STORE, NOW)).isEqualTo(3);

        verify(notifications).notify(any(User.class), eq(NotificationKind.STORE_NEW_PRODUCT), any(), isNull(),
                eq("/stores/ayzer"), eq(true));
        // 2 turned emails off, 4 has no confirmed address: in-app and push only.
        verify(notifications, org.mockito.Mockito.times(2)).notify(any(User.class),
                eq(NotificationKind.STORE_NEW_PRODUCT), any(), isNull(), eq("/stores/ayzer"), eq(false));
        verify(store, never()).claim(eq(3L), anyLong(), any(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void theTextNamesTheStoreAndTheProductInTheRecipientsLanguage() {
        when(catalog.byIds(List.of(PRODUCT))).thenReturn(List.of(product()));
        when(store.fans(eq(STORE), eq(PRODUCT), any())).thenReturn(List.of(1L));
        when(settings.findEmailDisabled(any())).thenReturn(List.of());
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE, true)));
        when(store.claim(anyLong(), anyLong(), any(), any())).thenReturn(true);

        notifier.notifyFans(PRODUCT, STORE, NOW);

        ArgumentCaptor<Function<Locale, Object[]>> args = ArgumentCaptor.forClass(Function.class);
        verify(notifications).notify(any(User.class), eq(NotificationKind.STORE_NEW_PRODUCT), args.capture(),
                isNull(), any(), anyBoolean());
        assertThat(args.getValue().apply(Locale.forLanguageTag("en"))).containsExactly("Ayzer", "New ring");
        assertThat(args.getValue().apply(Locale.forLanguageTag("az"))).containsExactly("Ayzer", "Yeni üzük");
    }

    @Test
    void aBuyerAlreadyToldTodayIsSkipped() {
        when(catalog.byIds(List.of(PRODUCT))).thenReturn(List.of(product()));
        when(store.fans(eq(STORE), eq(PRODUCT), any())).thenReturn(List.of(1L));
        when(settings.findEmailDisabled(any())).thenReturn(List.of());
        when(users.findAllById(any())).thenReturn(List.of(user(1L, UserStatus.ACTIVE, true)));
        // Another approval of the same store claimed the buyer first.
        when(store.claim(anyLong(), anyLong(), any(), any())).thenReturn(false);

        assertThat(notifier.notifyFans(PRODUCT, STORE, NOW)).isZero();
        verify(notifications, never()).notify(any(), any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void aProductApprovedAtNightWaitsInTheQueueForTheMorning() {
        oneFanAndAQueuedProduct();
        ProductFirstPublished event = new ProductFirstPublished(PRODUCT, STORE);
        // 23:30 and 08:59 in Baku.
        for (String night : List.of("2026-12-13T19:30:00Z", "2026-12-14T04:59:00Z")) {
            StoreNewsNotifier atNight = notifierAt(night);
            atNight.queue(event);
            atNight.onFirstPublished(event);
            verify(store).enqueue(PRODUCT, STORE, Instant.parse(night));
        }
        verify(store, never()).dequeue(anyLong());
        verifyTold(0);

        when(store.queued(anyInt())).thenReturn(List.of(new StoreNewsStore.Queued(PRODUCT, STORE)));
        StoreNewsJob job = new StoreNewsJob(store, notifier, mock(LockingTaskExecutor.class), Clock.systemUTC());
        assertThat(job.runUnlessQuiet(Instant.parse("2026-12-14T04:15:00Z"))).isZero();
        verifyTold(0);
        // 09:15 in Baku.
        assertThat(job.runUnlessQuiet(Instant.parse("2026-12-14T05:15:00Z"))).isOne();
        verifyTold(1);
    }

    @Test
    void aProductApprovedInTheDayIsAnnouncedAtOnce() {
        oneFanAndAQueuedProduct();
        notifier.onFirstPublished(new ProductFirstPublished(PRODUCT, STORE));
        verifyTold(1);
    }

    @Test
    void aProductAnotherRunTookIsNotAnnouncedAgain() {
        oneFanAndAQueuedProduct();
        when(store.dequeue(PRODUCT)).thenReturn(false);
        assertThat(notifier.deliver(PRODUCT, STORE, NOW)).isZero();
        verifyTold(0);
    }

    @Test
    void anUnlistedProductTellsNobody() {
        when(catalog.byIds(List.of(PRODUCT))).thenReturn(List.of());

        assertThat(notifier.notifyFans(PRODUCT, STORE, NOW)).isZero();
        verify(store, never()).fans(anyLong(), anyLong(), any());
    }
}
