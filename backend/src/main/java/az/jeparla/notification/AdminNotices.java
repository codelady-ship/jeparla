package az.jeparla.notification;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.common.dto.PageDto;
import az.jeparla.notification.dto.NotificationDto;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import org.springframework.context.MessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tells every active admin what waits for a decision (#633): in the app, and by browser push where the admin turned it
 * on. No email: the batch notice of the intake (V79) already sends one. Events of the same kind and store are one row
 * until the admin reads it, and each admin reads for themselves.
 */
@Service
public class AdminNotices {

    /** One row of {@code kind} for the store; a second event before it is read counts up instead. */
    private static final String ADD = """
            INSERT INTO notifications (user_id, kind, language, title, body, link, store_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (user_id, kind, store_id) WHERE read_at IS NULL AND store_id IS NOT NULL
            DO UPDATE SET item_count = notifications.item_count + 1, created_at = EXCLUDED.created_at
            RETURNING item_count
            """;

    /** Of the given notices, those whose work still waits; only what came before the notice counts. */
    private static final String WAITING = """
            SELECT n.id FROM notifications n JOIN stores s ON s.id = n.store_id
            WHERE n.id = ANY (?) AND CASE n.kind
                WHEN 'ADMIN_STORE_APPLIED' THEN s.status = 'PENDING'
                WHEN 'ADMIN_DOCUMENT_SENT' THEN EXISTS (
                    SELECT 1 FROM verification_documents d
                    WHERE d.store_id = s.id AND d.status = 'PENDING' AND d.created_at <= n.created_at)
                ELSE EXISTS (
                    SELECT 1 FROM products p
                    WHERE p.store_id = s.id AND p.deleted_at IS NULL
                      AND (p.status = 'IN_REVIEW' AND coalesce(p.submitted_at, p.updated_at) <= n.created_at
                           OR p.status = 'DRAFT' AND p.review_requested_at <= n.created_at))
                END
            """;

    private final JdbcTemplate jdbc;
    private final UserRepository users;
    private final MessageSource messages;
    private final SupportProperties support;
    private final PushChannel push;
    private final Clock clock;

    public AdminNotices(JdbcTemplate jdbc, UserRepository users, MessageSource messages, SupportProperties support,
            PushChannel push, Clock clock) {
        this.jdbc = jdbc;
        this.users = users;
        this.messages = messages;
        this.support = support;
        this.push = push;
        this.clock = clock;
    }

    /** Call after the change was written, in its transaction: a rolled back change tells nobody anything. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void tell(NotificationKind kind, long storeId, String storeName) {
        String link = kind.adminLink(storeId);
        for (User admin : users.findActiveAdmins()) {
            String language = admin.getPreferredLocale().code();
            Locale locale = Locale.forLanguageTag(language);
            // One line: the name is what the seller typed.
            Object[] name = {storeName.replaceAll("\\s+", " ").strip()};
            String title = messages.getMessage(kind.messageKey() + ".title", name, locale);
            String body = messages.getMessage(kind.messageKey() + ".body", name, locale);
            Integer count = jdbc.queryForObject(ADD, Integer.class, admin.getId(), kind.name(), language, title, body,
                    link, storeId, Timestamp.from(clock.instant()));
            if (count != null && count == 1) {
                push.sendAfterCommit(admin.getId(), title, body, support.siteUrl() + "/" + language + link);
            }
        }
    }

    /** The user's own notices with whether the decision each asks for was made. */
    PageDto<NotificationDto> withState(PageDto<NotificationDto> page) {
        Long[] tasks = page.content().stream().filter(notice -> notice.kind().adminTask()).map(NotificationDto::id)
                .toArray(Long[]::new);
        if (tasks.length == 0) {
            return page;
        }
        Set<Long> waiting = new HashSet<>(jdbc.query(WAITING, (row, n) -> row.getLong(1), (Object) tasks));
        return new PageDto<>(page.content().stream()
                .map(notice -> notice.kind().adminTask() ? notice.handled(!waiting.contains(notice.id())) : notice)
                .toList(), page.page(), page.size(), page.totalElements(), page.totalPages());
    }
}
