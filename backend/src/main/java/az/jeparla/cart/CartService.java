package az.jeparla.cart;

import az.jeparla.auth.CurrentUser;
import az.jeparla.cart.dto.CartImportRequest;
import az.jeparla.cart.dto.CartItemDto;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.product.Product;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.ProductVariant;
import az.jeparla.product.dto.ProductSummaryDto;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The signed-in buyer's cart (#359) on {@code cart_items}. The user is always the token's subject, never a
 * parameter, so nobody reads or changes another user's cart. Adding and removing are idempotent. Only listed
 * products can be added; one hidden later stays in the cart but is left out of the list until listed again.
 */
@Service
@PreAuthorize("hasRole('USER')")
public class CartService {

    /** Most products one cart holds. */
    public static final int MAX_ITEMS = 100;

    private final CartRepository cart;
    private final ProductCatalogService catalog;
    private final Clock clock;

    public CartService(CartRepository cart, ProductCatalogService catalog, Clock clock) {
        this.cart = cart;
        this.catalog = catalog;
        this.clock = clock;
    }

    /** The user's listed cart products, newest first, with today's and the price when added. */
    @Transactional(readOnly = true)
    public List<CartItemDto> list() {
        List<CartItem> rows = cart.findByUserIdNewestFirst(CurrentUser.id());
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Long, ProductSummaryDto> listed = catalog.byIds(rows.stream().map(c -> c.getProduct().getId()).toList())
                .stream().collect(Collectors.toMap(ProductSummaryDto::id, Function.identity()));
        return rows.stream()
                .filter(c -> listed.containsKey(c.getProduct().getId()))
                .map(c -> new CartItemDto(listed.get(c.getProduct().getId()), c.getCreatedAt(),
                        c.getSavedPrice() == null ? null : MoneyDto.of(c.getSavedPrice(), c.getSavedCurrency())))
                .toList();
    }

    /**
     * Adds a listed product (404 otherwise) with its current price; adding it again changes nothing. 409
     * {@code cart.limit} over {@value #MAX_ITEMS} products.
     */
    @Transactional
    public void add(long productId) {
        long userId = CurrentUser.id();
        Product product = catalog.requireListed(productId);
        if (cart.existsByUserIdAndProductId(userId, productId)) {
            return;
        }
        if (cart.countByUserId(userId) >= MAX_ITEMS) {
            throw new ApiException(HttpStatus.CONFLICT, "cart.limit");
        }
        ProductVariant cheapest = product.cheapestVariant().orElseThrow(ApiException::notFound);
        cart.insertIfAbsent(userId, productId, cheapest.getPrice(), cheapest.getCurrency().getCurrencyCode());
    }

    /** Removes a product from the cart; unknown or absent ones are fine (idempotent). */
    @Transactional
    public void remove(long productId) {
        cart.deleteByUserIdAndProductId(CurrentUser.id(), productId);
    }

    /**
     * Merges a guest's cart after sign-in: listed products only, already added ones and anything over the limit
     * skipped. A product the account does not have yet keeps the price and time the guest added it. Returns the
     * merged list.
     */
    @Transactional
    public List<CartItemDto> importAll(List<Long> productIds, List<CartImportRequest.SavedPrice> prices) {
        long userId = CurrentUser.id();
        if (productIds.isEmpty()) {
            return list();
        }
        Map<Long, CartImportRequest.SavedPrice> saved = new HashMap<>();
        for (CartImportRequest.SavedPrice price : prices) {
            saved.putIfAbsent(price.productId(), price);
        }
        Instant now = clock.instant();
        long count = cart.countByUserId(userId);
        for (ProductSummaryDto product : catalog.byIds(productIds.stream().distinct().toList())) {
            if (count >= MAX_ITEMS) {
                break;
            }
            CartImportRequest.SavedPrice guest = saved.get(product.id());
            if (guest != null) {
                Instant at = guest.savedAt().isAfter(now) ? now : guest.savedAt();
                count += cart.insertSavedIfAbsent(userId, product.id(), new BigDecimal(guest.amount()),
                        guest.currency(), at);
            } else {
                count += cart.insertIfAbsent(userId, product.id(), new BigDecimal(product.priceFrom().amount()),
                        product.priceFrom().currency());
            }
        }
        return list();
    }
}
