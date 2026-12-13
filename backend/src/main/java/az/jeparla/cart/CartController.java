package az.jeparla.cart;

import az.jeparla.cart.dto.CartImportRequest;
import az.jeparla.cart.dto.CartItemDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The signed-in buyer's cart (#359): a "want to buy" list, no payment and nothing reserved. Always the token's own
 * cart; never cached ({@code Cache-Control: no-store}). Guests keep theirs in the browser and import it after
 * sign-in.
 */
@RestController
@RequestMapping("/api/v1/cart")
@PreAuthorize("hasRole('USER')")
@Tag(name = "Cart", description = "Products the signed-in user wants to buy (no payment, nothing reserved)")
public class CartController {

    private final CartService cart;

    public CartController(CartService cart) {
        this.cart = cart;
    }

    @GetMapping
    @Operation(summary = "My cart, newest first, with today's and the price when added",
            description = "Products no longer listed are left out (they come back when listed again).")
    public List<CartItemDto> list() {
        return cart.list();
    }

    @PutMapping("/{productId}")
    @Operation(summary = "Add a product (idempotent)",
            description = "Adding it again changes nothing; the first price stays.")
    @ApiResponse(responseCode = "204", description = "Added")
    @ApiResponse(responseCode = "404", description = "Unknown or not listed product")
    @ApiResponse(responseCode = "409", description = "cart.limit (" + CartService.MAX_ITEMS + " products)")
    public ResponseEntity<Void> add(@PathVariable long productId) {
        cart.add(productId);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{productId}")
    @Operation(summary = "Remove a product from the cart (idempotent)")
    @ApiResponse(responseCode = "204", description = "Removed, or was not in the cart")
    public ResponseEntity<Void> remove(@PathVariable long productId) {
        cart.remove(productId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/import")
    @Operation(summary = "Merge the guest's cart after sign-in",
            description = "Up to 100 ids; unknown, hidden and already added ones are skipped, so it can be repeated. "
                    + "Returns the merged cart.")
    public List<CartItemDto> importAll(@Valid @RequestBody CartImportRequest request) {
        return cart.importAll(request.productIds(), request.prices() == null ? List.of() : request.prices());
    }
}
