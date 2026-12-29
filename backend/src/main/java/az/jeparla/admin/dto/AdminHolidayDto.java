package az.jeparla.admin.dto;

import az.jeparla.campaign.Holiday;
import az.jeparla.common.dto.LocalizedTextDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

/** A holiday in the admin catalog settings (#360): hidden ones too. {@code yearly}: the same day every year. */
@Schema(name = "AdminHoliday", requiredProperties = {"id", "name", "day", "yearly", "active"})
public record AdminHolidayDto(long id, LocalizedTextDto name, LocalDate day, boolean yearly, boolean active) {

    public static AdminHolidayDto of(Holiday holiday) {
        return new AdminHolidayDto(holiday.getId(), LocalizedTextDto.of(holiday.getName()), holiday.getDay(),
                holiday.isYearly(), holiday.isActive());
    }
}
