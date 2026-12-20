package az.jeparla.promo;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.promo.dto.MyPromoDto;
import az.jeparla.promo.dto.PromoCodeRequest;
import az.jeparla.promo.dto.PromoConfirmRequest;
import az.jeparla.promo.dto.PromoStoreDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** The customer's promo code (#399). */
@RestController
@Tag(name = "Promo codes", description = "The signed-in customer's promo code and the stores that take one")
public class PromoController {

    private final PromoService promo;
    private final RateLimitService rateLimits;

    public PromoController(PromoService promo, RateLimitService rateLimits) {
        this.promo = promo;
        this.rateLimits = rateLimits;
    }

    @GetMapping("/api/v1/promo-stores")
    @Operation(summary = "Stores that take promo codes now, with their discount (public)")
    public List<PromoStoreDto> stores() {
        return promo.openStores();
    }

    @GetMapping("/api/v1/promo")
    @PreAuthorize("hasRole('USER')")
    @Operation(summary = "My promo code, its use and the stores where it works")
    public MyPromoDto mine() {
        return promo.mine();
    }

    @PostMapping("/api/v1/promo")
    @PreAuthorize("hasRole('USER')")
    @Operation(summary = "Get my promo code; asking again gives the same one",
            description = "400 promo.phone, 409 promo.phone_used (the number has a code in another account).")
    public MyPromoDto create(@Valid @RequestBody PromoCodeRequest request) {
        checkLimit();
        return promo.create(request);
    }

    @PostMapping("/api/v1/promo/confirm")
    @PreAuthorize("hasRole('USER')")
    @Operation(summary = "I used my code in this store; cannot be taken back",
            description = "409 promo.no_code, promo.other_store, promo.store_closed, promo.own_store.")
    public MyPromoDto confirm(@Valid @RequestBody PromoConfirmRequest request) {
        checkLimit();
        return promo.confirm(request.storeId());
    }

    private void checkLimit() {
        rateLimits.check(RateLimitPolicy.PROMO_CUSTOMER_ACCOUNT, "user:" + CurrentUser.id());
    }
}
