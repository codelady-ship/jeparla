package az.jeparla.promo;

import az.jeparla.common.dto.PageDto;
import az.jeparla.promo.dto.AdminPromoUseDto;
import az.jeparla.promo.dto.InfluencerActiveRequest;
import az.jeparla.promo.dto.InfluencerDto;
import az.jeparla.promo.dto.InfluencerRequest;
import az.jeparla.promo.dto.PromoPhoneRequest;
import az.jeparla.promo.dto.PromoReportDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Promo code sales, report and influencers for the admins (#399). */
@RestController
@RequestMapping("/api/v1/admin/promo")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: promo codes", description = "Promo code sales, the three-month report and influencers (ADMIN)")
public class AdminPromoController {

    private final AdminPromoService promo;

    public AdminPromoController(AdminPromoService promo) {
        this.promo = promo;
    }

    @GetMapping("/uses")
    @Operation(summary = "Which customer bought in which store, with which code and when, newest first")
    public PageDto<AdminPromoUseDto> uses(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return promo.uses(page, size);
    }

    @GetMapping("/report")
    @Operation(summary = "Promo code customers per store in the last three months",
            description = "Only sales both sides confirmed count; one-sided ones are separate numbers.")
    public PromoReportDto report() {
        return promo.report();
    }

    @GetMapping("/influencers")
    @Operation(summary = "Influencer codes, newest first")
    public List<InfluencerDto> influencers() {
        return promo.influencers();
    }

    @PostMapping("/influencers")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Make a code for an influencer")
    public InfluencerDto addInfluencer(@Valid @RequestBody InfluencerRequest request) {
        return promo.addInfluencer(request);
    }

    @PostMapping("/phones/release")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Let a number have a promo code again",
            description = "Deletes what is kept of a number whose account used a code and was deleted. Audited without "
                    + "the number. 404 when nothing is kept, 409 when an existing account has a code with it.")
    public void releasePhone(@Valid @RequestBody PromoPhoneRequest request) {
        promo.releasePhone(request.phone());
    }

    @PutMapping("/influencers/{id}")
    @Operation(summary = "Turn an influencer's code on or off")
    public InfluencerDto setActive(@PathVariable long id, @Valid @RequestBody InfluencerActiveRequest request) {
        return promo.setActive(id, request.active());
    }
}
