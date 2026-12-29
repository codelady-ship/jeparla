package az.jeparla.admin;

import az.jeparla.admin.dto.AdminHolidayDto;
import az.jeparla.admin.dto.HolidayRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Holidays stores are reminded of a week before (#360). ADMIN only, every write audited. */
@RestController
@RequestMapping("/api/v1/admin/holidays")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: holidays", description = "Holidays stores can plan a campaign for (ADMIN)")
public class AdminHolidayController {

    private final AdminHolidayService holidays;

    public AdminHolidayController(AdminHolidayService holidays) {
        this.holidays = holidays;
    }

    @GetMapping
    @Operation(summary = "Every holiday, hidden ones too")
    public List<AdminHolidayDto> list() {
        return holidays.list();
    }

    @PostMapping
    @Operation(summary = "Add a holiday")
    @ApiResponse(responseCode = "201", description = "Created")
    @ApiResponse(responseCode = "409", description = "admin.holiday_limit")
    public ResponseEntity<AdminHolidayDto> create(@Valid @RequestBody HolidayRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(holidays.create(request));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Change or hide a holiday",
            description = "Stores already told about its next date are told again only when the date changes.")
    public AdminHolidayDto update(@PathVariable long id, @Valid @RequestBody HolidayRequest request) {
        return holidays.update(id, request);
    }
}
