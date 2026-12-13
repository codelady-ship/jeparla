package az.jeparla.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import az.jeparla.auth.User;
import az.jeparla.common.i18n.Language;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * The support line of notifications (#138, #167): without a configured contact the in-app notification names
 * the help page path in the recipient's language, the email its absolute URL, since it is read outside the site.
 */
class NotificationServiceTests {

    private final NotificationRepository notifications = mock(NotificationRepository.class);
    private final EmailOutboxRepository outbox = mock(EmailOutboxRepository.class);
    private final PushChannel push = mock(PushChannel.class);

    private static final UnsubscribeTokens TOKENS = new UnsubscribeTokens("a-test-secret-of-at-least-32-bytes!!");

    private static ResourceBundleMessageSource messages() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("messages");
        source.setDefaultEncoding("UTF-8");
        source.setFallbackToSystemLocale(false);
        return source;
    }

    private Notification notifyStoreRejected(SupportProperties support, Language language) {
        when(notifications.save(any(Notification.class))).thenAnswer(invocation -> invocation.getArgument(0));
        NotificationService service = new NotificationService(notifications, outbox, messages(), support, TOKENS, push,
                Clock.fixed(Instant.parse("2026-11-10T09:00:00Z"), ZoneOffset.UTC));
        User seller = new User("satici@jeparla.test", null, "hash", "Satıcı");
        seller.setPreferredLocale(language);
        return service.notify(seller, NotificationKind.STORE_REJECTED,
                locale -> new Object[] {"Qızıl Ev", "VÖEN"}, null, "/merchant/store");
    }

    private String emailBody() {
        ArgumentCaptor<EmailOutboxMessage> email = ArgumentCaptor.forClass(EmailOutboxMessage.class);
        verify(outbox).save(email.capture());
        return email.getValue().getBody();
    }

    @Test
    void withoutContactTheAppNamesTheHelpPathAndTheEmailItsAbsoluteUrl() {
        SupportProperties none = new SupportProperties("", "", "/help", "https://jeparla.az/");
        Notification notification = notifyStoreRejected(none, Language.EN);

        assertThat(notification.getBody()).endsWith("\n\nSupport: the help page on the site, /en/help");
        assertThat(emailBody())
                .contains("\n\nSupport: the help page on the site, https://jeparla.az/en/help\n\n")
                .doesNotContain(", /help")
                .doesNotContain(", /en/help");
    }

    @Test
    void theHelpPageIsInTheRecipientsLanguage() {
        SupportProperties none = new SupportProperties("", "", "/help", "https://jeparla.az");

        assertThat(notifyStoreRejected(none, Language.RU).getBody())
                .endsWith("Поддержка: страница помощи на сайте, /ru/help");
        assertThat(emailBody()).contains("Поддержка: страница помощи на сайте, https://jeparla.az/ru/help");
    }

    @Test
    void aConfiguredContactIsTheSameInTheAppAndTheEmail() {
        SupportProperties contact = new SupportProperties("destek@jeparla.az", "", "/help", "https://jeparla.az");
        Notification notification = notifyStoreRejected(contact, Language.AZ);

        assertThat(notification.getBody()).endsWith("\n\nDəstək: destek@jeparla.az");
        assertThat(emailBody()).contains("\n\nDəstək: destek@jeparla.az\n\n").doesNotContain("/help");
    }

    @Test
    void aReadyAiResultNamesTheProductInEachLanguageWithoutTheSupportLine() {
        SupportProperties contact = new SupportProperties("destek@jeparla.az", "", "/help", "https://jeparla.az");
        when(notifications.save(any(Notification.class))).thenAnswer(invocation -> invocation.getArgument(0));
        NotificationService service = new NotificationService(notifications, outbox, messages(), contact, TOKENS, push,
                Clock.fixed(Instant.parse("2026-11-23T09:00:00Z"), ZoneOffset.UTC));
        for (Language language : Language.values()) {
            User seller = new User("satici@jeparla.test", null, "hash", "Satıcı");
            seller.setPreferredLocale(language);
            Notification notification = service.notify(seller, NotificationKind.AI_RESULT_READY,
                    locale -> new Object[] {"Qızıl üzük"}, null, "/merchant/products/7/ai-studio");

            assertThat(notification.getTitle()).isNotBlank().doesNotStartWith("notification.");
            assertThat(notification.getBody()).contains("Qızıl üzük").contains("AI Studio")
                    .doesNotContain("destek@jeparla.az");
            assertThat(notification.getLink()).isEqualTo("/merchant/products/7/ai-studio");
        }
    }

    // ------------------------------------------------------------------ buyer notices (#365)

    private NotificationService buyerService() {
        when(notifications.save(any(Notification.class))).thenAnswer(invocation -> invocation.getArgument(0));
        return new NotificationService(notifications, outbox, messages(),
                new SupportProperties("", "", "/help", "https://jeparla.az"), TOKENS, push,
                Clock.fixed(Instant.parse("2026-12-13T09:00:00Z"), ZoneOffset.UTC));
    }

    private static User buyer(Language language) {
        User buyer = new User("alici@jeparla.test", null, "hash", "Alıcı");
        buyer.setPreferredLocale(language);
        ReflectionTestUtils.setField(buyer, "id", 42L);
        return buyer;
    }

    @Test
    void aPriceEmailLinksToTheProductAndEndsWithAOneClickUnsubscribeLink() {
        Notification notification = buyerService().notify(buyer(Language.EN), NotificationKind.PRICE_DROPPED,
                locale -> new Object[] {"Gold ring", "100 ₼", "95 ₼"}, null, "/products/gold-ring", true);

        ArgumentCaptor<EmailOutboxMessage> email = ArgumentCaptor.forClass(EmailOutboxMessage.class);
        verify(outbox).save(email.capture());
        String token = TOKENS.token(42L);
        assertThat(email.getValue().getBody())
                .contains("Product page: https://jeparla.az/en/products/gold-ring")
                .contains("https://jeparla.az/en/unsubscribe#token=" + token)
                .doesNotContain("in your account, in the notification settings.\n");
        assertThat(email.getValue().getListUnsubscribe())
                .isEqualTo("https://jeparla.az/api/email/unsubscribe?token=" + token);
        assertThat(TOKENS.verify(token)).hasValue(42L);
        // The in-app notice keeps the locale-free path and has no unsubscribe link.
        assertThat(notification.getLink()).isEqualTo("/products/gold-ring");
        assertThat(notification.getBody()).doesNotContain("unsubscribe");
        verify(push).sendAfterCommit(42L, "Price dropped", notification.getBody(),
                "https://jeparla.az/en/products/gold-ring");
    }

    @Test
    void storeNewsLinksToTheStorePageInTheRecipientsLanguage() {
        buyerService().notify(buyer(Language.RU), NotificationKind.STORE_NEW_PRODUCT,
                locale -> new Object[] {"Ayzer", "Кольцо"}, null, "/stores/ayzer", true);

        ArgumentCaptor<EmailOutboxMessage> email = ArgumentCaptor.forClass(EmailOutboxMessage.class);
        verify(outbox).save(email.capture());
        assertThat(email.getValue().getSubject()).isEqualTo("Новый товар в магазине, который вам нравится");
        assertThat(email.getValue().getBody()).contains("«Ayzer» добавил новый товар: «Кольцо»")
                .contains("Страница магазина: https://jeparla.az/ru/stores/ayzer")
                .contains("https://jeparla.az/ru/unsubscribe#token=");
    }

    @Test
    void afterTenBuyerEmailsInADayOnlyTheInAppNoticeAndThePushAreMade() {
        when(outbox.countByUserAndKindsSince(org.mockito.ArgumentMatchers.eq(42L), any(),
                org.mockito.ArgumentMatchers.eq(Instant.parse("2026-12-12T09:00:00Z"))))
                .thenReturn((long) NotificationService.DAILY_BUYER_EMAILS);

        buyerService().notify(buyer(Language.AZ), NotificationKind.PRICE_TARGET_REACHED,
                locale -> new Object[] {"Üzük", "90 ₼", "89 ₼"}, null, "/products/uzuk", true);

        verify(notifications).save(any(Notification.class));
        verify(outbox, never()).save(any(EmailOutboxMessage.class));
        verify(push).sendAfterCommit(org.mockito.ArgumentMatchers.eq(42L), any(), any(), any());
    }

    @Test
    void underTheCapTheEmailIsQueued() {
        when(outbox.countByUserAndKindsSince(org.mockito.ArgumentMatchers.anyLong(), any(), any()))
                .thenReturn((long) NotificationService.DAILY_BUYER_EMAILS - 1);

        buyerService().notify(buyer(Language.AZ), NotificationKind.PRICE_DROPPED,
                locale -> new Object[] {"Üzük", "100 ₼", "95 ₼"}, null, "/products/uzuk", true);

        verify(outbox).save(any(EmailOutboxMessage.class));
    }

    @Test
    void sellerNoticesAreNotCappedNotPushedAndHaveNoUnsubscribeHeader() {
        Notification notification = notifyStoreRejected(
                new SupportProperties("", "", "/help", "https://jeparla.az"), Language.AZ);

        assertThat(notification).isNotNull();
        ArgumentCaptor<EmailOutboxMessage> email = ArgumentCaptor.forClass(EmailOutboxMessage.class);
        verify(outbox).save(email.capture());
        assertThat(email.getValue().getListUnsubscribe()).isNull();
        verify(outbox, never()).countByUserAndKindsSince(org.mockito.ArgumentMatchers.anyLong(), any(), any());
        verify(push, never()).sendAfterCommit(org.mockito.ArgumentMatchers.anyLong(), any(), any(), any());
    }
}
