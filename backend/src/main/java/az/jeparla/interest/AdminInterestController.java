package az.jeparla.interest;

import az.jeparla.common.dto.PageDto;
import az.jeparla.interest.dto.AdminInterestRowDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Interest per product across stores (#359): ADMIN only, counts only. */
@RestController
@RequestMapping("/api/v1/admin/interest")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: interest", description = "Saves, cart adds, WhatsApp clicks and price targets per product (ADMIN)")
public class AdminInterestController {

    private final InterestService interest;

    public AdminInterestController(InterestService interest) {
        this.interest = interest;
    }

    @GetMapping
    @Operation(summary = "Interest per product in the last days, most first; optionally one store",
            description = "No buyer is named.")
    @ApiResponse(responseCode = "400", description = "interest.days (1-365), admin.page")
    public PageDto<AdminInterestRowDto> all(@RequestParam(defaultValue = "30") int days,
            @RequestParam(required = false) Long storeId, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return interest.all(days, storeId, page, size);
    }
}
