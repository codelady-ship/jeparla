package az.jeparla.plan;

import az.jeparla.plan.dto.StorePlanDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The seller asks for the PREMIUM plan (#397): MERCHANT only, always the store of the signed-in user. */
@RestController
@RequestMapping("/api/v1/merchant")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: store plan", description = "Ask for the PREMIUM plan (MERCHANT)")
public class MerchantStorePlanController {

    private final MerchantStorePlanService plans;

    public MerchantStorePlanController(MerchantStorePlanService plans) {
        this.plans = plans;
    }

    @PostMapping("/store/plan-request")
    @Operation(summary = "Ask for the PREMIUM plan",
            description = "One open request per store: asking again returns the open one. The admins are notified and "
                    + "the team contacts the seller; the plan does not change and nothing is charged.")
    public StorePlanDto request() {
        return plans.request();
    }
}
