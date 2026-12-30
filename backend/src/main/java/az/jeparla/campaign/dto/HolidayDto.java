package az.jeparla.campaign.dto;

import az.jeparla.campaign.Holiday;
import az.jeparla.common.dto.LocalizedTextDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

/** A coming holiday a store can plan a campaign for (#360); {@code date} is its next day. */
@Schema(name = "Holiday", requiredProperties = {"id", "name", "date"})
public record HolidayDto(long id, LocalizedTextDto name, LocalDate date) {

    public static HolidayDto of(Holiday holiday, LocalDate date) {
        return new HolidayDto(holiday.getId(), LocalizedTextDto.of(holiday.getName()), date);
    }
}
