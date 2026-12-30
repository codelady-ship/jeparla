package az.jeparla.intake;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.notification.SupportProperties;
import az.jeparla.product.CatalogLocks;
import az.jeparla.store.Store;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.support.ResourceBundleMessageSource;

/** The text of the 30 photo notice, with and without a support phone, in every language. No database. */
class IntakeServiceTests {

    private static final Instant NOW = Instant.parse("2026-12-15T10:00:00Z");

    private final ResourceBundleMessageSource messages = new ResourceBundleMessageSource();

    IntakeServiceTests() {
        messages.setBasename("messages");
        messages.setDefaultEncoding("UTF-8");
        messages.setFallbackToSystemLocale(false);
    }

    @SuppressWarnings("unchecked")
    private String body(String phone, String language) {
        IntakeStore intake = mock(IntakeStore.class);
        NotificationService notifications = mock(NotificationService.class);
        Store store = mock(Store.class);
        User owner = mock(User.class);
        when(store.getId()).thenReturn(7L);
        when(store.getOwner()).thenReturn(owner);
        when(intake.waiting(7L)).thenReturn(Optional.empty());
        when(intake.originalPhotos(7L)).thenReturn(30L);
        when(intake.claimPhotoNotice(anyLong(), any())).thenReturn(true);
        new IntakeService(intake, mock(UserRepository.class), notifications,
                new SupportProperties("", "", "/help", "https://jeparla.az", phone), messages,
                mock(EntityManager.class), mock(CatalogLocks.class), new IntakeProperties(24)).changed(store, false, NOW);

        ArgumentCaptor<Function<Locale, Object[]>> args = ArgumentCaptor.forClass(Function.class);
        verify(notifications).notify(eq(owner), eq(NotificationKind.CATALOG_PHOTOS_REACHED), args.capture(), isNull(),
                eq("/merchant/products"));
        Locale locale = Locale.forLanguageTag(language);
        return messages.getMessage("notification.catalog_photos_reached.body", args.getValue().apply(locale), locale);
    }

    @Test
    void withAPhoneTheNoticeSaysWhatToWriteAndWhere() {
        for (String language : new String[] {"az", "en", "ru"}) {
            assertThat(body("0500000000", language)).as(language)
                    .contains("30", "+994 50 000 00 00", "kataloqu yüklədim", "WhatsApp").doesNotContain("{");
        }
    }

    @Test
    void withoutAPhoneTheSentenceIsLeftOut() {
        for (String language : new String[] {"az", "en", "ru"}) {
            assertThat(body("", language)).as(language).contains("30").endsWith(".")
                    .doesNotContain("WhatsApp", "kataloqu", "{");
        }
    }
}
