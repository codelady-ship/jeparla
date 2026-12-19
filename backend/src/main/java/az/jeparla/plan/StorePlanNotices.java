package az.jeparla.plan;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.store.Store;
import az.jeparla.store.StorePlan;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import org.springframework.context.MessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tells every active admin, in the app only, that the plan period of a store ends within {@link #DAYS_BEFORE} days and
 * again when it has ended (#397). Only approved stores count: an application, a rejected or a blocked store is told
 * about once it is approved. A period that is already over gets only the second notice.
 *
 * <p>They are also told when a seller asks for PREMIUM ({@link #requested}).
 *
 * <p>The store row remembers the end date it was told about ({@code plan_ending_notice_for},
 * {@code plan_ended_notice_for}), so each notice is sent once, and again after an admin moves the date.
 */
@Service
public class StorePlanNotices {

    static final int DAYS_BEFORE = 7;

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    /** A store whose admins are to be told; {@code ended} false: the period ends soon. */
    record Due(long storeId, String slug, String name, StorePlan plan, LocalDate endsOn, boolean ended) {
    }

    private final JdbcTemplate jdbc;
    private final UserRepository users;
    private final NotificationService notifications;
    private final MessageSource messages;

    public StorePlanNotices(JdbcTemplate jdbc, UserRepository users, NotificationService notifications,
            MessageSource messages) {
        this.jdbc = jdbc;
        this.users = users;
        this.notifications = notifications;
        this.messages = messages;
    }

    /** Stores with a notice to send on {@code today}, the earliest end first. */
    @Transactional(readOnly = true)
    public List<Due> due(LocalDate today) {
        return jdbc.query("""
                SELECT id, slug, name, plan, plan_ends_on, plan_ends_on <= ? AS ended
                FROM stores
                WHERE status = 'APPROVED'
                  AND ((plan_ends_on <= ? AND plan_ended_notice_for IS DISTINCT FROM plan_ends_on)
                    OR (plan_ends_on > ? AND plan_ends_on <= ? AND plan_ending_notice_for IS DISTINCT FROM plan_ends_on))
                ORDER BY plan_ends_on, id
                """,
                (rs, row) -> new Due(rs.getLong("id"), rs.getString("slug"), rs.getString("name"),
                        StorePlan.valueOf(rs.getString("plan")), rs.getObject("plan_ends_on", LocalDate.class),
                        rs.getBoolean("ended")),
                today, today, today, today.plusDays(DAYS_BEFORE));
    }

    /**
     * Sends one notice to every active admin. False when there is nobody to tell (tried again later), or when the plan
     * changed or was told about meanwhile.
     */
    @Transactional
    public boolean send(Due due) {
        List<User> admins = users.findActiveAdmins();
        if (admins.isEmpty()) {
            return false;
        }
        String column = due.ended() ? "plan_ended_notice_for" : "plan_ending_notice_for";
        int marked = jdbc.update("UPDATE stores SET " + column + " = plan_ends_on WHERE id = ? AND plan = ?"
                + " AND plan_ends_on = ? AND " + column + " IS DISTINCT FROM plan_ends_on",
                due.storeId(), due.plan().name(), due.endsOn());
        if (marked == 0) {
            return false;
        }
        NotificationKind kind = due.ended() ? NotificationKind.STORE_PLAN_ENDED : NotificationKind.STORE_PLAN_ENDING;
        for (User admin : admins) {
            notifications.notify(admin, kind, locale -> new Object[] {due.name(),
                    messages.getMessage(due.plan().messageKey(), null, locale), DATE.format(due.endsOn())},
                    null, "/admin/stores?q=" + due.slug(), false);
        }
        return true;
    }

    /** Tells every active admin that the seller of {@code store} asked for PREMIUM. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void requested(Store store) {
        for (User admin : users.findActiveAdmins()) {
            notifications.notify(admin, NotificationKind.STORE_PLAN_REQUESTED,
                    locale -> new Object[] {store.getName()}, null, "/admin/stores?q=" + store.getSlug(), false);
        }
    }

    /** An admin who sets a period that is already over knows it: no "ended" notice about it. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void planChanged(long storeId, LocalDate today) {
        jdbc.update("UPDATE stores SET plan_ended_notice_for = plan_ends_on WHERE id = ? AND plan_ends_on < ?",
                storeId, today);
    }
}
