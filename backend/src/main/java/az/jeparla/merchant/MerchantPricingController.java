package az.jeparla.merchant;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.merchant.dto.BulkStatusResultDto;
import az.jeparla.merchant.dto.PriceRuleRequest;
import az.jeparla.merchant.dto.PricingExampleDto;
import az.jeparla.merchant.dto.PricingPreviewDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.PositiveOrZero;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The percentage over the metal price and the price limits of the seller's own products (#360). */
@RestController
@RequestMapping("/api/v1/merchant/pricing")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: pricing", description = "Metal-linked price rule of many own products (MERCHANT)")
public class MerchantPricingController {

    private final MerchantPricingService pricing;
    private final RateLimitService rateLimits;

    public MerchantPricingController(MerchantPricingService pricing, RateLimitService rateLimits) {
        this.pricing = pricing;
        this.rateLimits = rateLimits;
    }

    @GetMapping("/example")
    @Operation(summary = "A worked example: 3 g of gold 585 at today's metal price with a percentage on top",
            description = "409 merchant.pricing_no_quote before the first daily metal price.")
    public PricingExampleDto example(
            @RequestParam(defaultValue = "20") @PositiveOrZero @Digits(integer = 3, fraction = 2) BigDecimal markupPercent) {
        return pricing.example(markupPercent);
    }

    @PostMapping("/preview")
    @Operation(summary = "The new price of each variant at today's metal price; saves nothing",
            description = "Per product: the plan, or why it cannot be changed (merchant.pricing_fashion, "
                    + "pricing_not_linked, pricing_no_quote, price_limits). 429 over pricing-preview-account.")
    public PricingPreviewDto preview(@Valid @RequestBody PriceRuleRequest request) {
        rateLimits.check(RateLimitPolicy.PRICING_PREVIEW_ACCOUNT, "user:" + CurrentUser.id());
        return pricing.preview(request);
    }

    @PostMapping("/apply")
    @Operation(summary = "Set the percentage and the limits of up to 100 own products, each on its own",
            description = "The same checks as the preview. 429 over pricing-change-account.")
    public List<BulkStatusResultDto> apply(@Valid @RequestBody PriceRuleRequest request) {
        rateLimits.check(RateLimitPolicy.PRICING_CHANGE_ACCOUNT, "user:" + CurrentUser.id());
        return pricing.apply(request);
    }
}
