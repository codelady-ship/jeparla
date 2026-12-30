package az.jeparla.admin;

import az.jeparla.admin.dto.AdminHolidayDto;
import az.jeparla.admin.dto.HolidayRequest;
import az.jeparla.campaign.Holiday;
import az.jeparla.campaign.HolidayRepository;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.i18n.LocalizedText;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Holidays the admin manages (#360): create, change, hide. Nothing is deleted; every write is audited. */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminHolidayService {

    private static final int MAX_HOLIDAYS = 100;
    private static final int FIRST_YEAR = 2020;
    private static final int LAST_YEAR = 2100;

    private final HolidayRepository holidays;
    private final AuditService audit;

    public AdminHolidayService(HolidayRepository holidays, AuditService audit) {
        this.holidays = holidays;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<AdminHolidayDto> list() {
        return holidays.findAllByOrderById().stream().map(AdminHolidayDto::of).toList();
    }

    @Transactional
    public AdminHolidayDto create(HolidayRequest request) {
        checkDay(request.day());
        if (holidays.count() >= MAX_HOLIDAYS) {
            throw new ApiException(HttpStatus.CONFLICT, "admin.holiday_limit", "form");
        }
        Holiday holiday = holidays.saveAndFlush(
                new Holiday(names(request), request.day(), request.yearly(), request.active()));
        record("HOLIDAY_CREATED", holiday);
        return AdminHolidayDto.of(holiday);
    }

    @Transactional
    public AdminHolidayDto update(long id, HolidayRequest request) {
        checkDay(request.day());
        Holiday holiday = holidays.findById(id).orElseThrow(ApiException::notFound);
        holiday.change(names(request), request.day(), request.yearly(), request.active());
        holidays.flush();
        record("HOLIDAY_UPDATED", holiday);
        return AdminHolidayDto.of(holiday);
    }

    private static void checkDay(LocalDate day) {
        if (day.getYear() < FIRST_YEAR || day.getYear() > LAST_YEAR) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.holiday_day", "day");
        }
    }

    private void record(String action, Holiday holiday) {
        audit.record(action, AuditTargetType.CATALOG, holiday.getId(), holiday.getName().az(), null,
                AuditDetails.of("kind", "holiday", "day", holiday.getDay().toString(), "yearly", holiday.isYearly(),
                        "active", holiday.isActive()));
    }

    private static LocalizedText names(HolidayRequest request) {
        return LocalizedText.of(request.name().az().strip(), request.name().en().strip(), request.name().ru().strip());
    }
}
