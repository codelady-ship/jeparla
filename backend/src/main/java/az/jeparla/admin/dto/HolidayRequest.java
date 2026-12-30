package az.jeparla.admin.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

/** Create or replace a holiday (#360). All three names are required. */
@Schema(name = "HolidayRequest", requiredProperties = {"name", "day", "yearly", "active"})
public record HolidayRequest(
        @NotNull @Valid CategoryRequest.NameRequest name,
        @NotNull LocalDate day,
        @NotNull Boolean yearly,
        @NotNull Boolean active) {
}
