package az.jeparla.merchant;

import az.jeparla.merchant.dto.MerchantIntakeDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The catalog intake of the seller's own store, found by the token. */
@RestController
@RequestMapping("/api/v1/merchant/store/intake")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: intake", description = "What of the store's uploads waits for the Jeparla team (MERCHANT)")
public class MerchantIntakeController {

    private final MerchantIntakeService intake;

    public MerchantIntakeController(MerchantIntakeService intake) {
        this.intake = intake;
    }

    @GetMapping
    @Operation(summary = "Waiting uploads and when they are ready",
            description = "Times are null when nothing waits. 404 merchant.no_store before the application.")
    public MerchantIntakeDto get() {
        return intake.get();
    }
}
