package az.jeparla.plan;

import az.jeparla.plan.dto.StorePlanDto;
import az.jeparla.plan.dto.StorePlanRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The plan of a store (#397): ADMIN only, audited. Reading it is part of GET /admin/stores. */
@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: store plans", description = "FREE or PREMIUM and the day the period ends (ADMIN)")
public class AdminStorePlanController {

    private final AdminStorePlanService plans;

    public AdminStorePlanController(AdminStorePlanService plans) {
        this.plans = plans;
    }

    @PutMapping("/stores/{id}/plan")
    @Operation(summary = "Set the plan of a store and the day it ends; extending is the same plan with a later day",
            description = "400 admin.plan_end_invalid: PREMIUM ends today or later, FREE on the join day or later, "
                    + "both at most 5 years ahead. Closes the seller's open request; the same plan and day again "
                    + "only does that. Nothing is charged.")
    public StorePlanDto change(@PathVariable long id, @Valid @RequestBody StorePlanRequest request) {
        return plans.change(id, request);
    }
}
