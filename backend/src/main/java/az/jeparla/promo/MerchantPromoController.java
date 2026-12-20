package az.jeparla.promo;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.promo.dto.MerchantPromoDto;
import az.jeparla.promo.dto.PromoEnterRequest;
import az.jeparla.promo.dto.PromoSettingsRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Promo codes in the seller's own store (#399). */
@RestController
@RequestMapping("/api/v1/merchant/promo")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: promo codes", description = "Promo codes in the own store (MERCHANT)")
public class MerchantPromoController {

    private final MerchantPromoService promo;
    private final RateLimitService rateLimits;

    public MerchantPromoController(MerchantPromoService promo, RateLimitService rateLimits) {
        this.promo = promo;
        this.rateLimits = rateLimits;
    }

    @GetMapping
    @Operation(summary = "The store's promo discount and its last entered codes")
    public MerchantPromoDto get() {
        return promo.get();
    }

    @PutMapping
    @Operation(summary = "Set the discount and whether the store takes codes",
            description = "The store pays the discount. 403 merchant.store_blocked.")
    public MerchantPromoDto save(@Valid @RequestBody PromoSettingsRequest request) {
        rateLimits.check(RateLimitPolicy.STORE_CHANGE_ACCOUNT, "user:" + CurrentUser.id());
        return promo.save(request);
    }

    @PostMapping("/uses")
    @Operation(summary = "Enter a customer's code, before giving the discount",
            description = "404 promo.code_unknown, promo.influencer_unknown; 409 promo.already_entered, "
                    + "promo.not_enabled, promo.own_store; 429 over the promo-enter-account rate limit.")
    public MerchantPromoDto enter(@Valid @RequestBody PromoEnterRequest request) {
        rateLimits.check(RateLimitPolicy.PROMO_ENTER_ACCOUNT, "user:" + CurrentUser.id());
        return promo.enter(request);
    }
}
