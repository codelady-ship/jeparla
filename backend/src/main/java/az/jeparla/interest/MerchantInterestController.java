package az.jeparla.interest;

import az.jeparla.interest.dto.MerchantInterestDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Interest in the products of the seller's own store (#359): MERCHANT only, counts only. */
@RestController
@RequestMapping("/api/v1/merchant/store/interest")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: interest", description = "Saves, cart adds, WhatsApp clicks and price targets per product")
public class MerchantInterestController {

    private final InterestService interest;

    public MerchantInterestController(InterestService interest) {
        this.interest = interest;
    }

    @GetMapping
    @Operation(summary = "Interest per product of the own store in the last days (today included, Asia/Baku)",
            description = "Products with any interest, most first, at most 100; totals over every product. No buyer "
                    + "is named.")
    @ApiResponse(responseCode = "400", description = "interest.days (1-365)")
    @ApiResponse(responseCode = "404", description = "merchant.no_store")
    public MerchantInterestDto mine(@RequestParam(defaultValue = "30") int days) {
        return interest.mine(days);
    }
}
