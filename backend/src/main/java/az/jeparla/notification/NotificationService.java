package az.jeparla.notification;

import az.jeparla.auth.CurrentUser;
import az.jeparla.auth.User;
import az.jeparla.common.dto.PageDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.i18n.Language;
import az.jeparla.notification.dto.NotificationDto;
import az.jeparla.notification.dto.UnreadCountDto;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;
import org.springframework.context.MessageSource;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Notifications (#138): an in-app notification for the recipient and, when they have an email address, an
 * email in the outbox, both in the recipient's language ({@code users.preferred_locale}) and in the
 * transaction of the event, so a rolled back decision tells nobody anything.
 */
@Service
public class NotificationService {

    private static final int MAX_PAGE_SIZE = 50;

    /**
     * At most this many buyer emails ({@link NotificationKind#buyerNotice()}) per user in {@link #EMAIL_CAP_WINDOW}
     * (#365): a target set again and again, or many price changes, never floods an inbox. In-app notices and push
     * are not capped.
     */
    static final int DAILY_BUYER_EMAILS = 10;

    static final Duration EMAIL_CAP_WINDOW = Duration.ofHours(24);

    private static final List<NotificationKind> BUYER_KINDS = Arrays.stream(NotificationKind.values())
            .filter(NotificationKind::buyerNotice).toList();

    private final NotificationRepository notifications;
    private final EmailOutboxRepository outbox;
    private final MessageSource messages;
    private final SupportProperties support;
    private final UnsubscribeTokens unsubscribe;
    private final PushChannel push;
    private final Clock clock;

    public NotificationService(NotificationRepository notifications, EmailOutboxRepository outbox,
            MessageSource messages, SupportProperties support, UnsubscribeTokens unsubscribe, PushChannel push,
            Clock clock) {
        this.notifications = notifications;
        this.outbox = outbox;
        this.messages = messages;
        this.support = support;
        this.unsubscribe = unsubscribe;
        this.push = push;
        this.clock = clock;
    }

    /**
     * Notifies {@code recipient}.
     *
     * @param args the arguments of {@code notification.<kind>.title} and {@code .body} for a locale (e.g. a reason in that language)
     * @param note optional free text of the reviewer, added after the body as {@code notification.note}
     * @param link frontend path to act on it, or null
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Notification notify(User recipient, NotificationKind kind, Function<Locale, Object[]> args, String note,
            String link) {
        return notify(recipient, kind, args, note, link, true);
    }

    /**
     * {@link #notify(User, NotificationKind, Function, String, String)} where the recipient may have turned emails
     * of this kind off (price notifications, #359): with {@code email} false only the in-app notification is made.
     * A kind with {@code notification.<kind>.email_footer} ends its email with that footer instead of the default
     * one. A buyer notice ({@link NotificationKind#buyerNotice()}, #365) is different: its email names the absolute
     * URL of {@code link} in the recipient's language and ends with a one-click unsubscribe link (also sent as the
     * {@code List-Unsubscribe} header), at most {@value #DAILY_BUYER_EMAILS} such emails go to a user a day, and it
     * is also sent by browser push.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Notification notify(User recipient, NotificationKind kind, Function<Locale, Object[]> args, String note,
            String link, boolean email) {
        Language language = recipient.getPreferredLocale();
        Locale locale = Locale.forLanguageTag(language.code());
        Object[] arguments = args.apply(locale);
        // One line: the title is also the subject of the email, and an argument may be a name the seller typed.
        String title = messages.getMessage(kind.messageKey() + ".title", arguments, locale)
                .replaceAll("\\s+", " ").strip();
        String body = messages.getMessage(kind.messageKey() + ".body", arguments, locale);
        if (note != null && !note.isBlank()) {
            body = body + "\n\n" + messages.getMessage("notification.note", new Object[] {note.strip()}, locale);
        }
        String appBody = body;
        String emailBody = body;
        if (kind.supportContact()) {
            appBody = appBody + "\n\n" + supportLine(locale, support.helpPath(language));
            emailBody = emailBody + "\n\n" + supportLine(locale, support.helpUrl(language));
        }
        Notification notification = notifications.save(
                new Notification(recipient, kind, language, title, appBody, link));
        String pageUrl = link == null || !link.startsWith("/") ? null : support.siteUrl() + "/" + language.code() + link;
        if (email && recipient.getEmail() != null && !recipient.getEmail().isBlank()) {
            if (kind.buyerNotice()) {
                queueBuyerEmail(recipient, notification, locale, title, emailBody, pageUrl);
            } else {
                String footer = messages.getMessage(kind.messageKey() + ".email_footer", null,
                        messages.getMessage("notification.email.footer", null, locale), locale);
                outbox.save(new EmailOutboxMessage(notification.getId(), recipient.getId(), recipient.getEmail(),
                        language, title, emailBody + "\n\n" + footer, clock.instant()));
            }
        }
        if (kind.buyerNotice() && recipient.getId() != null) {
            push.sendAfterCommit(recipient.getId(), title, body, pageUrl);
        }
        return notification;
    }

    /**
     * The email of a buyer notice (#365): the page link, the one-click unsubscribe link and header, and nothing once
     * the user got {@value #DAILY_BUYER_EMAILS} of them in the last day.
     */
    private void queueBuyerEmail(User recipient, Notification notification, Locale locale, String title,
            String body, String pageUrl) {
        Instant now = clock.instant();
        if (recipient.getId() != null && outbox.countByUserAndKindsSince(recipient.getId(), BUYER_KINDS,
                now.minus(EMAIL_CAP_WINDOW)) >= DAILY_BUYER_EMAILS) {
            return;
        }
        Language language = recipient.getPreferredLocale();
        String token = unsubscribe.token(recipient.getId());
        String text = body;
        if (pageUrl != null) {
            text = text + "\n\n" + messages.getMessage(notification.getKind().messageKey() + ".email_link",
                    new Object[] {pageUrl}, locale);
        }
        String unsubscribePage = support.siteUrl() + "/" + language.code() + "/unsubscribe#token=" + token;
        text = text + "\n\n" + messages.getMessage("notification.buyer.email_footer",
                new Object[] {unsubscribePage}, locale);
        // RFC 8058 one-click: mail apps POST to this URL (the site forwards it to the API).
        String oneClick = support.siteUrl() + "/api/email/unsubscribe?token=" + token;
        outbox.save(new EmailOutboxMessage(notification.getId(), recipient.getId(), recipient.getEmail(), language,
                title, text, now, oneClick));
    }

    /**
     * Queues an account email with a one-time link (#131): email verification or password reset. Email only, in
     * the recipient's language: no in-app notification, which would keep the link in {@code notifications}. The
     * body loses the link once the email is sent or the link expires ({@link EmailOutboxMessage#REDACTED_BODY}).
     *
     * @param to        address the link goes to (the account's email)
     * @param kind      {@code email.<kind>.subject} and {@code email.<kind>.body} in the message files
     * @param args      arguments of the body for a locale
     * @param expiresAt when the link stops working
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void queueAccountEmail(User recipient, String to, String kind, Function<Locale, Object[]> args,
            Instant expiresAt) {
        Language language = recipient.getPreferredLocale();
        Locale locale = Locale.forLanguageTag(language.code());
        String subject = messages.getMessage("email." + kind + ".subject", null, locale);
        String body = messages.getMessage("email." + kind + ".body", args.apply(locale), locale) + "\n\n"
                + messages.getMessage("email.account.footer", null, locale);
        outbox.save(EmailOutboxMessage.oneTimeLink(recipient.getId(), to, language, subject, body, clock.instant(),
                expiresAt));
    }

    /** Gives up and redacts one-time link emails whose link has expired (#131). Returns how many were redacted. */
    @Transactional
    public int redactExpiredLinks() {
        Instant now = clock.instant();
        outbox.giveUpExpired(now);
        return outbox.redactExpired(now, EmailOutboxMessage.REDACTED_BODY);
    }

    /**
     * Where to turn (#138): the configured support email and URL, or else the help page {@code help}. The email is
     * read outside the site, so it names the absolute URL of the help page (#167), the app its path.
     */
    private String supportLine(Locale locale, String help) {
        if (support.hasContact()) {
            return messages.getMessage("notification.support", new Object[] {support.contact()}, locale);
        }
        return messages.getMessage("notification.support.help", new Object[] {help}, locale);
    }

    /** The signed-in user's notifications, newest first. */
    @PreAuthorize("isAuthenticated()")
    @Transactional(readOnly = true)
    public PageDto<NotificationDto> mine(int page, int size) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "notifications.page");
        }
        return PageDto.of(notifications.findByUserIdOrderByCreatedAtDescIdDesc(CurrentUser.id(),
                PageRequest.of(page, size)), NotificationDto::of);
    }

    @PreAuthorize("isAuthenticated()")
    @Transactional(readOnly = true)
    public UnreadCountDto unread() {
        return new UnreadCountDto(notifications.countByUserIdAndReadAtIsNull(CurrentUser.id()));
    }

    /** Marks one of the user's notifications read; someone else's is 404 (ids are sequential). */
    @PreAuthorize("isAuthenticated()")
    @Transactional
    public NotificationDto markRead(long id) {
        Notification notification = notifications.findByIdAndUserId(id, CurrentUser.id())
                .orElseThrow(ApiException::notFound);
        notification.markRead(clock.instant());
        return NotificationDto.of(notification);
    }

    @PreAuthorize("isAuthenticated()")
    @Transactional
    public UnreadCountDto markAllRead() {
        Instant now = clock.instant();
        notifications.markAllRead(CurrentUser.id(), now);
        return new UnreadCountDto(0);
    }
}
