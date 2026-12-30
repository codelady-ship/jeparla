package az.jeparla.campaign;

import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.auth.UserStatus;
import az.jeparla.campaign.dto.HolidayDto;
import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Coming holidays (#360): the list for the seller's campaign form, and the notice every approved store gets once,
 * a week before. In the cabinet only, no email: taking part is the store's choice.
 */
@Service
public class HolidayNotices {

    static final int DAYS_BEFORE = 7;
    /** How far ahead the campaign form names holidays. */
    static final int DAYS_LISTED = 60;

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    private final HolidayRepository holidays;
    private final JdbcTemplate jdbc;
    private final UserRepository users;
    private final NotificationService notifications;

    public HolidayNotices(HolidayRepository holidays, JdbcTemplate jdbc, UserRepository users,
            NotificationService notifications) {
        this.holidays = holidays;
        this.jdbc = jdbc;
        this.users = users;
        this.notifications = notifications;
    }

    /** Shown holidays from {@code today} on, the nearest first. */
    @Transactional(readOnly = true)
    public List<HolidayDto> coming(LocalDate today) {
        return coming(today, DAYS_LISTED);
    }

    private List<HolidayDto> coming(LocalDate today, int days) {
        LocalDate last = today.plusDays(days);
        return holidays.findByActiveTrueOrderById().stream()
                .flatMap(holiday -> holiday.next(today).filter(date -> !date.isAfter(last))
                        .map(date -> HolidayDto.of(holiday, date)).stream())
                .sorted(Comparator.comparing(HolidayDto::date)).toList();
    }

    /** Holidays within a week, tomorrow at the earliest: on the day itself there is nothing left to plan. */
    @Transactional(readOnly = true)
    public List<HolidayDto> due(LocalDate today) {
        return coming(today.plusDays(1), DAYS_BEFORE - 1);
    }

    /** Tells the owner of every approved store about one holiday; how many were told, 0 when it was done before. */
    @Transactional
    public int send(HolidayDto due) {
        Holiday holiday = holidays.findById(due.id()).orElseThrow();
        if (!holiday.markNotified(due.date())) {
            return 0;
        }
        List<Long> owners = jdbc.queryForList(
                "SELECT DISTINCT owner_id FROM stores WHERE status = 'APPROVED' ORDER BY owner_id", Long.class);
        int told = 0;
        for (User owner : users.findAllById(owners)) {
            if (owner.getStatus() != UserStatus.ACTIVE) {
                continue;
            }
            notifications.notify(owner, NotificationKind.HOLIDAY_COMING,
                    locale -> new Object[] {name(due.name(), locale.getLanguage()), DATE.format(due.date())}, null,
                    "/merchant/pricing?holiday=" + due.id(), false);
            told++;
        }
        return told;
    }

    private static String name(LocalizedTextDto name, String language) {
        return switch (language) {
            case "en" -> name.en();
            case "ru" -> name.ru();
            default -> name.az();
        };
    }
}
